import { NextResponse } from "next/server";
import {
  FRED_WINDOW_MS,
  fredNextReleaseDate,
  quoteStatus,
  worstStatus,
  type MarketStatus,
} from "@/lib/market/normalize";
import { getSupabaseAdmin } from "@/lib/supabase";

export const revalidate = 0;

// FRED 宏观数据库（圣路易斯联储）：美债收益率与核心宏观数据。
// 全部 10 个系列：DGS2 / DGS10 / DGS30、CPI / 核心 CPI、PCE / 核心 PCE、GDP、失业率、非农就业。
// 需要站长注册的 FRED_API_KEY（免费，https://fred.stlouisfed.org/docs/api/api_key.html）。
// 未配置时返回 { configured: false }，页面显示「待配置」诚实空态。
// FRED 是官方数据（每个交易日/月/季一个观测值），不是盘中实时价，按观测日期展示。
// P1-C1/C2：频率按系列标注（不要全标“日频”：只有 DGS 是日频，CPI/PCE/失业率/
// 非农是月频，GDP 是季频）；发布日期取 FRED 系列的 last_updated（系列最后更新时间，
// 接近最新观测值的发布时间），取不到时为 null，不编造。
// v2.4.4：状态改按“距下次预期发布”判（lib/market/normalize.ts fredNextReleaseDate）：
// 月频/季频的最新观测值在下次发布日前即为 LIVE，不再用 45/120 天固定年龄窗口误标
// DELAYED；日频仍用 3 天窗口。响应每系列附 nextRelease（下次预计发布日）。
// 修正快照：每次拉取后把各系列最近 12 个观测值与库中快照比对，同一观测日期数值
// 变化即记一条修正（旧值 → 新值），响应附最近 10 条 revisions 供宏观页展示。
// 快照逻辑全程失败放行（表不存在/库不可用时静默停用），绝不影响主数据返回。
const SERIES: { id: string; name: string; unit: string; frequency: "daily" | "monthly" | "quarterly" }[] = [
  { id: "DGS2", name: "美债 2 年收益率", unit: "%", frequency: "daily" },
  { id: "DGS10", name: "美债 10 年收益率", unit: "%", frequency: "daily" },
  { id: "DGS30", name: "美债 30 年收益率", unit: "%", frequency: "daily" },
  { id: "CPIAUCSL", name: "CPI（全部城镇消费者）", unit: "指数", frequency: "monthly" },
  { id: "CPILFESL", name: "核心 CPI", unit: "指数", frequency: "monthly" },
  { id: "PCEPI", name: "PCE 物价指数", unit: "指数", frequency: "monthly" },
  { id: "PCEPILFE", name: "核心 PCE 物价指数", unit: "指数", frequency: "monthly" },
  { id: "GDP", name: "GDP（名义）", unit: "十亿美元", frequency: "quarterly" },
  { id: "UNRATE", name: "失业率", unit: "%", frequency: "monthly" },
  { id: "PAYEMS", name: "非农就业人数", unit: "千人", frequency: "monthly" },
];

type Obs = { date: string; value: number };

async function fetchSeries(id: string, key: string): Promise<Obs[]> {
  const url =
    `https://api.stlouisfed.org/fred/series/observations?series_id=${id}` +
    `&api_key=${encodeURIComponent(key)}&file_type=json&sort_order=desc&limit=120`;
  const r = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error(`FRED returned ${r.status}`);
  const d = await r.json();
  const obs: Obs[] = (Array.isArray(d?.observations) ? d.observations : [])
    .filter((o: { value?: string }) => o?.value !== undefined && o.value !== "." && o.value !== "")
    .map((o: { date: string; value: string }) => ({ date: o.date, value: Number(o.value) }))
    .filter((o: Obs) => Number.isFinite(o.value))
    .reverse();
  return obs;
}

// 系列元数据：取 last_updated 作发布日期（接近最新观测值的发布时间）。
// 取不到时返回 null，不编造；失败不影响主数据。
async function fetchReleaseDate(id: string, key: string): Promise<string | null> {
  try {
    const url =
      `https://api.stlouisfed.org/fred/series?series_id=${id}` +
      `&api_key=${encodeURIComponent(key)}&file_type=json`;
    const r = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (!r.ok) return null;
    const d = await r.json();
    const lu = d?.seriess?.[0]?.last_updated;
    if (typeof lu !== "string" || !lu) return null;
    // last_updated 形如 "2026-10-29 08:03:33-05"（时区只有小时，无分钟）；
    // V8 的 Date.parse 不接受 "-05" 这种偏移，必须补成 "-05:00" 才能解析。
    const iso = lu.replace(" ", "T").replace(/([+-]\d{2})$/, "$1:00");
    const t = Date.parse(iso);
    return Number.isFinite(t) ? new Date(t).toISOString() : null;
  } catch {
    return null;
  }
}

// ---------- 修正快照（v2.4.4） ----------
// 每次拉取后，把各系列最近 SNAPSHOT_CHECK_N 个观测值与 fred_snapshots 比对：
// 新观测值入库；同一观测日期数值变化即在 fred_revisions 记一条（旧值 → 新值）。
// 只比对最近 12 个观测值（修正几乎都发生在这里；GDP 年度修正覆盖 3 年，季频 12 个
// 正好 3 年；CPI 季节调整覆盖 5 年，超出部分暂不追踪）。
// 全程失败放行：getSupabaseAdmin 抛错、表不存在（迁移 0019 未执行）、库不可用时
// 全部走 catch 返回空，绝不影响主数据。修正记录去重靠唯一约束
// (series_id, obs_date, old_value, new_value)，重复写入自动忽略。
const SNAPSHOT_CHECK_N = 12;

type FredRevision = {
  series: string;
  obsDate: string;
  oldValue: number;
  newValue: number;
  detectedAt: string;
};

async function recordFredSnapshots(
  series: { id: string; history: Obs[] }[],
): Promise<void> {
  const db = getSupabaseAdmin();
  await Promise.all(
    series.map(async (s) => {
      const recent = s.history.slice(-SNAPSHOT_CHECK_N);
      if (recent.length === 0) return;
      const dates = recent.map((o) => o.date);
      const { data, error } = await db
        .from("fred_snapshots")
        .select("obs_date, value")
        .eq("series_id", s.id)
        .in("obs_date", dates);
      if (error) throw error;
      const known = new Map<string, number>(
        (data ?? []).map((r: { obs_date: string; value: number }) => [r.obs_date, Number(r.value)]),
      );
      const now = new Date().toISOString();
      const fresh: { series_id: string; obs_date: string; value: number; first_seen_at: string; last_seen_at: string }[] = [];
      const changed: { series_id: string; obs_date: string; value: number; last_seen_at: string }[] = [];
      const revisions: { series_id: string; obs_date: string; old_value: number; new_value: number }[] = [];
      for (const o of recent) {
        const prev = known.get(o.date);
        if (prev === undefined) {
          fresh.push({ series_id: s.id, obs_date: o.date, value: o.value, first_seen_at: now, last_seen_at: now });
        } else if (Math.abs(prev - o.value) > 1e-9) {
          revisions.push({ series_id: s.id, obs_date: o.date, old_value: prev, new_value: o.value });
          changed.push({ series_id: s.id, obs_date: o.date, value: o.value, last_seen_at: now });
        }
      }
      if (fresh.length > 0) {
        const { error: e1 } = await db.from("fred_snapshots").insert(fresh);
        if (e1) throw e1;
      }
      if (revisions.length > 0) {
        // 修正记录去重：同一 series/日期/旧值→新值只记一次。
        const { error: e2 } = await db
          .from("fred_revisions")
          .upsert(revisions, { onConflict: "series_id,obs_date,old_value,new_value", ignoreDuplicates: true });
        if (e2) throw e2;
        for (const c of changed) {
          const { error: e3 } = await db
            .from("fred_snapshots")
            .update({ value: c.value, last_seen_at: c.last_seen_at })
            .eq("series_id", c.series_id)
            .eq("obs_date", c.obs_date);
          if (e3) throw e3;
        }
      }
    }),
  );
}

// 最近 10 条修正记录（失败放行 → 空数组）。
async function fetchRecentRevisions(): Promise<FredRevision[]> {
  try {
    const db = getSupabaseAdmin();
    const { data, error } = await db
      .from("fred_revisions")
      .select("series_id, obs_date, old_value, new_value, detected_at")
      .order("detected_at", { ascending: false })
      .limit(10);
    if (error) return [];
    return (data ?? []).map((r: { series_id: string; obs_date: string; old_value: number; new_value: number; detected_at: string }) => ({
      series: r.series_id,
      obsDate: r.obs_date,
      oldValue: Number(r.old_value),
      newValue: Number(r.new_value),
      detectedAt: r.detected_at,
    }));
  } catch {
    return [];
  }
}

export async function GET(req: Request) {
  const key = process.env.FRED_API_KEY;
  if (!key) {
    // 国内站未配 FRED key 时，服务端向已配置的海外站同接口取数（同一份官方数据），
    // 避免访客看到「待配置」空态。海外站自身无 key 时不回环请求自己。
    const host = new URL(req.url).hostname;
    if (!host.includes("vercel.app")) {
      try {
        const qs = new URL(req.url).search;
        const r = await fetch(`https://whale-hunt-capital.vercel.app/api/fred${qs}`, {
          cache: "no-store",
          signal: AbortSignal.timeout(15000),
        });
        const d = await r.json().catch(() => null);
        if (r.ok && d?.configured) {
          return NextResponse.json(d, {
            headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120" },
          });
        }
      } catch {
        // 备用线路失败则落到诚实空态
      }
    }
    return NextResponse.json(
      { configured: false, series: [], note: "宏观数据暂不可用" },
      { headers: { "Cache-Control": "no-store" } },
    );
  }
  const fetchedAt = new Date();
  const { searchParams } = new URL(req.url);
  const wanted = searchParams.get("series");
  const list = wanted
    ? SERIES.filter((s) => wanted.split(",").map((x) => x.trim().toUpperCase()).includes(s.id))
    : SERIES;
  const picked = list.length > 0 ? list : SERIES;
  const results = await Promise.all(
    picked.map(async (s) => {
      try {
        const [history, releaseDate] = await Promise.all([
          fetchSeries(s.id, key),
          fetchReleaseDate(s.id, key),
        ]);
        const latest = history[history.length - 1] ?? null;
        // marketTime = 观测日期；状态：日频按 3 天年龄窗口，月频/季频按距下次预期发布判。
        const marketTime = latest ? new Date(`${latest.date}T00:00:00Z`).toISOString() : null;
        const nextRelease = fredNextReleaseDate(s.id, s.frequency, latest?.date ?? null);
        const status: MarketStatus = quoteStatus(marketTime, fetchedAt, "fred", {
          fredWindowMs: FRED_WINDOW_MS[s.frequency],
          fredNextRelease: nextRelease,
        });
        return {
          id: s.id,
          name: s.name,
          unit: s.unit,
          frequency: s.frequency,
          value: latest?.value ?? null,
          date: latest?.date ?? null,
          releaseDate,
          nextRelease,
          marketTime,
          fetchedAt: fetchedAt.toISOString(),
          status,
          history,
        };
      } catch {
        return {
          id: s.id,
          name: s.name,
          unit: s.unit,
          frequency: s.frequency,
          value: null,
          date: null,
          releaseDate: null,
          nextRelease: null,
          marketTime: null,
          fetchedAt: fetchedAt.toISOString(),
          status: "ERROR" as MarketStatus,
          history: [],
          error: true,
        };
      }
    }),
  );
  const ok = results.some((x) => x.value !== null);
  if (!ok) {
    return NextResponse.json(
      { configured: true, error: "FRED 数据暂不可用", series: results, fetchedAt: fetchedAt.toISOString(), status: "ERROR" },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }
  // 修正快照：失败放行（表不存在/库不可用时静默停用），绝不影响主数据返回。
  const revisions = await (async () => {
    try {
      await recordFredSnapshots(results.filter((x) => !x.error && x.history.length > 0));
    } catch {
      // 静默：快照写失败不影响本次响应。
    }
    return fetchRecentRevisions();
  })();
  // 性能：FRED 是官方数据（每天/月/季一个观测值），60 秒缓存足够；重复访问命中 CDN。
  return NextResponse.json(
    {
      configured: true,
      fetchedAt: fetchedAt.toISOString(),
      status: worstStatus(results.map((x) => x.status)),
      series: results,
      revisions,
    },
    { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120" } },
  );
}
