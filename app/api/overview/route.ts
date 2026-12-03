import { NextResponse } from "next/server";

export const revalidate = 0;

// 全球关键报价：Yahoo Finance 公开接口（v8 chart，无需 Key）。
// 黄金/白银取 COMEX 期货盘中报价（页面上如实注明），并算金银比。
const ITEMS: { id: string; label: string; symbol: string; yahoo: string; note: string }[] = [
  { id: "gold", label: "黄金", symbol: "XAU/USD", yahoo: "GC=F", note: "COMEX 期货盘中报价" },
  { id: "silver", label: "白银", symbol: "XAG/USD", yahoo: "SI=F", note: "COMEX 期货盘中报价" },
  { id: "dxy", label: "美元指数", symbol: "DXY", yahoo: "DX-Y.NYB", note: "ICE 美元指数" },
  { id: "sp500", label: "标普 500", symbol: "S&P 500", yahoo: "^GSPC", note: "盘中报价" },
  { id: "nasdaq", label: "纳斯达克", symbol: "NASDAQ", yahoo: "^IXIC", note: "盘中报价" },
  { id: "dow", label: "道琼斯", symbol: "DOW", yahoo: "^DJI", note: "盘中报价" },
];

type Item = {
  id: string;
  label: string;
  name: string;
  symbol: string;
  price: number;
  change: number;
  changePercent: number;
  note: string;
};

async function fetchOne(it: (typeof ITEMS)[number]): Promise<Item | null> {
  try {
    const r = await fetch(
      `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(it.yahoo)}?range=5d&interval=1d`,
      { cache: "no-store", signal: AbortSignal.timeout(8000), headers: { "User-Agent": "Mozilla/5.0" } },
    );
    if (!r.ok) return null;
    const d = await r.json();
    const result = d?.chart?.result?.[0];
    if (!result) return null;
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
    if (bars.length === 0) return null;
    const last = bars[bars.length - 1];
    const prevBar = bars.length > 1 ? bars[bars.length - 2] : null;
    const price = last.close;
    const prev = prevBar?.close ?? last.open;
    if (typeof price !== "number" || typeof prev !== "number" || !prev) return null;
    return {
      id: it.id,
      label: it.label,
      name: it.label,
      symbol: it.symbol,
      price,
      change: price - prev,
      changePercent: ((price - prev) / prev) * 100,
      note: it.note,
    };
  } catch {
    return null;
  }
}

export async function GET() {
  const results = await Promise.all(ITEMS.map(fetchOne));
  const items = results.filter((x): x is Item => x !== null);
  if (items.length === 0) {
    return NextResponse.json({ error: "全球报价暂不可用" }, { status: 502 });
  }
  const gold = items.find((x) => x.id === "gold");
  const silver = items.find((x) => x.id === "silver");
  const goldSilverRatio =
    gold && silver && silver.price ? Number((gold.price / silver.price).toFixed(2)) : null;
  const missing = ITEMS.filter((x) => !items.some((y) => y.id === x.id)).map((x) => x.id);
  // 性能：行情 30 秒缓存。Vercel Edge CDN 按 s-maxage 缓存，重复访问命中 CDN（~0.1s），
  // 上游 Yahoo 只在缓存过期时才拉；stale-while-revalidate 让过期瞬间仍先返回旧值、后台刷新。
  return NextResponse.json(
    { asOf: new Date().toISOString(), source: "Yahoo Finance 公开报价", items, goldSilverRatio, missing },
    { headers: { "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60" } },
  );
}
