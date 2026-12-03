import { NextResponse } from "next/server";
import {
  FRED_WINDOW_MS,
  quoteStatus,
  worstStatus,
  type MarketStatus,
} from "@/lib/market/normalize";

export const revalidate = 0;

// FRED 宏观数据库（圣路易斯联储）：美债收益率与核心宏观数据。
// 全部 10 个系列：DGS2 / DGS10 / DGS30、CPI / 核心 CPI、PCE / 核心 PCE、GDP、失业率、非农就业。
// 需要站长注册的 FRED_API_KEY（免费，https://fred.stlouisfed.org/docs/api/api_key.html）。
// 未配置时返回 { configured: false }，页面显示「待配置」诚实空态。
// FRED 是官方数据（每个交易日/月/季一个观测值），不是盘中实时价，按观测日期展示。
// P1-C1/C2：频率按系列标注（不要全标“日频”：只有 DGS 是日频，CPI/PCE/失业率/
// 非农是月频，GDP 是季频）；发布日期取 FRED 系列的 last_updated（系列最后更新时间，
// 接近最新观测值的发布时间），取不到时为 null，不编造。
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

export async function GET(req: Request) {
  const key = process.env.FRED_API_KEY;
  if (!key) {
    return NextResponse.json(
      { configured: false, series: [], note: "尚未配置 FRED_API_KEY" },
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
        // marketTime = 观测日期；status 按频率窗口判（日频 3 天、月频 45 天、季频 120 天）。
        const marketTime = latest ? new Date(`${latest.date}T00:00:00Z`).toISOString() : null;
        const status: MarketStatus = quoteStatus(marketTime, fetchedAt, "fred", {
          fredWindowMs: FRED_WINDOW_MS[s.frequency],
        });
        return {
          id: s.id,
          name: s.name,
          unit: s.unit,
          frequency: s.frequency,
          value: latest?.value ?? null,
          date: latest?.date ?? null,
          releaseDate,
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
  // 性能：FRED 是官方数据（每天/月/季一个观测值），60 秒缓存足够；重复访问命中 CDN。
  return NextResponse.json(
    {
      configured: true,
      fetchedAt: fetchedAt.toISOString(),
      status: worstStatus(results.map((x) => x.status)),
      series: results,
    },
    { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120" } },
  );
}
