import { NextResponse } from "next/server";

export const revalidate = 0;

// 美股科技股：18 只龙头，用 TradingView 公开报价（scanner symbol 接口，无需 Key）。
// 名单固定写死，与数据终端一致。约每 15–30 秒刷新一次，属快速轮询而非逐秒推送。
const STOCKS: { symbol: string; exchange: string; nameZh: string }[] = [
  { symbol: "AAPL", exchange: "NASDAQ", nameZh: "苹果" },
  { symbol: "NVDA", exchange: "NASDAQ", nameZh: "英伟达" },
  { symbol: "GOOGL", exchange: "NASDAQ", nameZh: "谷歌" },
  { symbol: "MSFT", exchange: "NASDAQ", nameZh: "微软" },
  { symbol: "AMZN", exchange: "NASDAQ", nameZh: "亚马逊" },
  { symbol: "TSM", exchange: "NYSE", nameZh: "台积电" },
  { symbol: "TSLA", exchange: "NASDAQ", nameZh: "特斯拉" },
  { symbol: "META", exchange: "NASDAQ", nameZh: "Meta" },
  { symbol: "AVGO", exchange: "NASDAQ", nameZh: "博通" },
  { symbol: "MU", exchange: "NASDAQ", nameZh: "美光科技" },
  { symbol: "AMD", exchange: "NASDAQ", nameZh: "超威半导体" },
  { symbol: "ASML", exchange: "NASDAQ", nameZh: "阿斯麦" },
  { symbol: "PLTR", exchange: "NASDAQ", nameZh: "Palantir" },
  { symbol: "INTC", exchange: "NASDAQ", nameZh: "英特尔" },
  { symbol: "NFLX", exchange: "NASDAQ", nameZh: "奈飞" },
  { symbol: "ARM", exchange: "NASDAQ", nameZh: "Arm" },
  { symbol: "QCOM", exchange: "NASDAQ", nameZh: "高通" },
  { symbol: "SMCI", exchange: "NASDAQ", nameZh: "超微电脑" },
];

type StockRow = {
  symbol: string;
  name: string;
  price: number;
  changePercent: number;
  open: number;
  high: number;
  low: number;
  volume: number;
  marketCap: number | null;
};

async function fetchOne(s: { symbol: string; exchange: string; nameZh: string }): Promise<StockRow | null> {
  try {
    const url =
      `https://scanner.tradingview.com/symbol?symbol=${s.exchange}:${s.symbol}` +
      `&fields=name,close,change,open,high,low,volume,market_cap_basic`;
    const r = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
      headers: { "User-Agent": "Mozilla/5.0" },
    });
    if (!r.ok) return null;
    const d = await r.json();
    if (typeof d?.close !== "number") return null;
    return {
      symbol: s.symbol,
      name: s.nameZh,
      price: d.close,
      changePercent: typeof d.change === "number" ? d.change : 0,
      open: d.open ?? d.close,
      high: d.high ?? d.close,
      low: d.low ?? d.close,
      volume: d.volume ?? 0,
      marketCap: typeof d.market_cap_basic === "number" ? d.market_cap_basic : null,
    };
  } catch {
    return null;
  }
}

export async function GET() {
  const results = await Promise.all(STOCKS.map(fetchOne));
  const stocks = results.filter((x): x is StockRow => x !== null);
  if (stocks.length === 0) {
    return NextResponse.json({ error: "美股科技股行情暂不可用" }, { status: 502 });
  }
  const missing = STOCKS.filter((s) => !stocks.some((x) => x.symbol === s.symbol)).map((s) => s.symbol);
  return NextResponse.json(
    { asOf: new Date().toISOString(), source: "TradingView 公开报价", items: stocks, missing },
    { headers: { "Cache-Control": "no-store" } },
  );
}
