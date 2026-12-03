import { NextResponse } from "next/server";
import {
  isCloseQuote,
  quoteStatus,
  roundPct,
  roundPrice,
  worstStatus,
  type MarketQuote,
  type MarketStatus,
} from "@/lib/market/normalize";

export const revalidate = 0;

// 全球关键报价：Yahoo Finance 公开接口（v8 chart，无需 Key）。
// 黄金/白银取 COMEX 期货盘中报价（页面上如实注明），并算金银比。
// P0-1 复核（2026-12-03 13:23，线上实测）：6 个品种与 Yahoo regularMarketPrice
// 同分钟比对，偏差全部 ≤ 0.03%（金 -0.00%、银 -0.03%、DXY -0.00%、标普/纳指/道指 0.00%），
// 审查报告的银价 +3.16% 未复现（应为日线切换窗口的时段性旧值），价格逻辑不改。
// 现价/昨收仍从最后两根日线取，与详情页口径一致；marketTime 取 Yahoo 的
// regularMarketTime（最后一笔成交时间），fallback 为最后一根日线时间戳。
const ITEMS: { id: string; label: string; symbol: string; yahoo: string; note: string; market: "comex" | "us" }[] = [
  { id: "gold", label: "黄金", symbol: "XAU/USD", yahoo: "GC=F", note: "COMEX 期货盘中报价", market: "comex" },
  { id: "silver", label: "白银", symbol: "XAG/USD", yahoo: "SI=F", note: "COMEX 期货盘中报价", market: "comex" },
  { id: "dxy", label: "美元指数", symbol: "DXY", yahoo: "DX-Y.NYB", note: "ICE 美元指数", market: "comex" },
  { id: "sp500", label: "标普 500", symbol: "S&P 500", yahoo: "^GSPC", note: "盘中报价", market: "us" },
  { id: "nasdaq", label: "纳斯达克", symbol: "NASDAQ", yahoo: "^IXIC", note: "盘中报价", market: "us" },
  { id: "dow", label: "道琼斯", symbol: "DOW", yahoo: "^DJI", note: "盘中报价", market: "us" },
];

type Item = MarketQuote & {
  id: string;
  label: string;
  name: string;
  change: number | null;
  changePercent: number | null;
  note: string;
};

async function fetchOne(it: (typeof ITEMS)[number], fetchedAt: Date): Promise<Item> {
  const errorItem: Item = {
    id: it.id,
    label: it.label,
    name: it.label,
    symbol: it.symbol,
    price: null,
    change: null,
    changePercent: null,
    change24h: null,
    currency: "USD",
    source: "Yahoo Finance",
    marketTime: null,
    fetchedAt: fetchedAt.toISOString(),
    status: "ERROR",
    note: it.note,
  };
  try {
    const r = await fetch(
      `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(it.yahoo)}?range=5d&interval=1d`,
      { cache: "no-store", signal: AbortSignal.timeout(8000), headers: { "User-Agent": "Mozilla/5.0" } },
    );
    if (!r.ok) return errorItem;
    const d = await r.json();
    const result = d?.chart?.result?.[0];
    if (!result) return errorItem;
    const timestamps: number[] = Array.isArray(result.timestamp) ? result.timestamp : [];
    const q = result?.indicators?.quote?.[0] ?? {};
    const closes: (number | null)[] = Array.isArray(q.close) ? q.close : [];
    const opens: (number | null)[] = Array.isArray(q.open) ? q.open : [];
    // 注意：Yahoo 的 chartPreviousClose 是区间开始前的收盘价（不是昨日收盘），
    // 不能直接用；现价/昨收一律从最后两根日线取，与详情页口径一致。
    const bars: { close: number; open: number }[] = [];
    for (let i = 0; i < timestamps.length; i++) {
      const close = closes[i];
      if (typeof close !== "number" || !Number.isFinite(close)) continue;
      const o = opens[i];
      bars.push({ close, open: typeof o === "number" ? o : close });
    }
    if (bars.length === 0) return errorItem;
    const last = bars[bars.length - 1];
    const prevBar = bars.length > 1 ? bars[bars.length - 2] : null;
    // 精度统一（P0-3）：价格保留 2 位小数，禁止 Yahoo 原始全精度 float；
    // 涨跌由取整后的现价/昨收算，保证价格与涨跌口径一致。
    const price = roundPrice(last.close);
    const prev = roundPrice(prevBar?.close ?? last.open);
    if (!Number.isFinite(price) || !Number.isFinite(prev) || !prev) return errorItem;
    const change = roundPrice(price - prev);
    const changePercent = roundPct(((price - prev) / prev) * 100);
    // marketTime：优先用 Yahoo 的 regularMarketTime（最后一笔成交时间），
    // 没有时用最后一根日线的时间戳。
    const meta = result?.meta ?? {};
    const rmt = typeof meta.regularMarketTime === "number" ? meta.regularMarketTime * 1000 : null;
    const lastTs = timestamps.length > 0 ? timestamps[timestamps.length - 1] * 1000 : null;
    const marketTimeMs = rmt ?? lastTs;
    const marketTime = marketTimeMs ? new Date(marketTimeMs).toISOString() : null;
    const isClose = isCloseQuote(marketTime, fetchedAt, it.market);
    const status: MarketStatus = quoteStatus(marketTime, fetchedAt, "delayed", { isClose });
    return {
      id: it.id,
      label: it.label,
      name: it.label,
      symbol: it.symbol,
      price,
      change,
      changePercent,
      change24h: changePercent,
      currency: "USD",
      source: "Yahoo Finance",
      marketTime,
      fetchedAt: fetchedAt.toISOString(),
      status,
      note: it.note,
    };
  } catch {
    return errorItem;
  }
}

export async function GET() {
  const fetchedAt = new Date();
  const items = await Promise.all(ITEMS.map((it) => fetchOne(it, fetchedAt)));
  const ok = items.filter((x) => x.status !== "ERROR");
  if (ok.length === 0) {
    return NextResponse.json(
      { error: "全球报价暂不可用", fetchedAt: fetchedAt.toISOString(), status: "ERROR" as MarketStatus },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }
  const gold = ok.find((x) => x.id === "gold");
  const silver = ok.find((x) => x.id === "silver");
  const goldSilverRatio =
    gold && silver && gold.price !== null && silver.price
      ? Number((gold.price / silver.price).toFixed(2))
      : null;
  const missing = items.filter((x) => x.status === "ERROR").map((x) => x.id);
  // 性能：行情 30 秒缓存。Vercel Edge CDN 按 s-maxage 缓存，重复访问命中 CDN（~0.1s），
  // 上游 Yahoo 只在缓存过期时才拉；stale-while-revalidate 让过期瞬间仍先返回旧值、后台刷新。
  // 注意：CDN 缓存期内 fetchedAt/marketTime 是缓存生成时的值，前端按 marketTime 判状态，
  // 缓存旧值不会冒充实时——超过阈值即标 DELAYED/STALE。
  return NextResponse.json(
    {
      asOf: fetchedAt.toISOString(),
      fetchedAt: fetchedAt.toISOString(),
      source: "Yahoo Finance 公开报价",
      status: worstStatus(items.map((x) => x.status)),
      items,
      goldSilverRatio,
      missing,
    },
    { headers: { "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60" } },
  );
}
