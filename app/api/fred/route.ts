import { NextResponse } from "next/server";

export const revalidate = 0;

// FRED 宏观数据库（圣路易斯联储）：美债收益率与核心宏观数据。
// 全部 10 个系列：DGS2 / DGS10 / DGS30、CPI / 核心 CPI、PCE / 核心 PCE、GDP、失业率、非农就业。
// 需要站长注册的 FRED_API_KEY（免费，https://fred.stlouisfed.org/docs/api/api_key.html）。
// 未配置时返回 { configured: false }，页面显示「待配置」诚实空态。
// FRED 是日频官方数据（每个交易日一个观测值），不是盘中实时价，按观测日期展示。
const SERIES: { id: string; name: string; unit: string }[] = [
  { id: "DGS2", name: "美债 2 年收益率", unit: "%" },
  { id: "DGS10", name: "美债 10 年收益率", unit: "%" },
  { id: "DGS30", name: "美债 30 年收益率", unit: "%" },
  { id: "CPIAUCSL", name: "CPI（全部城镇消费者）", unit: "指数" },
  { id: "CPILFESL", name: "核心 CPI", unit: "指数" },
  { id: "PCEPI", name: "PCE 物价指数", unit: "指数" },
  { id: "PCEPILFE", name: "核心 PCE 物价指数", unit: "指数" },
  { id: "GDP", name: "GDP（名义）", unit: "十亿美元" },
  { id: "UNRATE", name: "失业率", unit: "%" },
  { id: "PAYEMS", name: "非农就业人数", unit: "千人" },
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

export async function GET(req: Request) {
  const key = process.env.FRED_API_KEY;
  if (!key) {
    return NextResponse.json(
      { configured: false, series: [], note: "尚未配置 FRED_API_KEY" },
      { headers: { "Cache-Control": "no-store" } },
    );
  }
  const { searchParams } = new URL(req.url);
  const wanted = searchParams.get("series");
  const list = wanted
    ? SERIES.filter((s) => wanted.split(",").map((x) => x.trim().toUpperCase()).includes(s.id))
    : SERIES;
  const picked = list.length > 0 ? list : SERIES;
  const results = await Promise.all(
    picked.map(async (s) => {
      try {
        const history = await fetchSeries(s.id, key);
        const latest = history[history.length - 1] ?? null;
        return {
          id: s.id,
          name: s.name,
          unit: s.unit,
          value: latest?.value ?? null,
          date: latest?.date ?? null,
          history,
        };
      } catch {
        return { id: s.id, name: s.name, unit: s.unit, value: null, date: null, history: [], error: true };
      }
    }),
  );
  const ok = results.some((x) => x.value !== null);
  if (!ok) {
    return NextResponse.json({ configured: true, error: "FRED 数据暂不可用", series: results }, { status: 502 });
  }
  // 性能：FRED 是日频官方数据（每天一个观测值），60 秒缓存足够；重复访问命中 CDN。
  return NextResponse.json(
    { configured: true, series: results },
    { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120" } },
  );
}
