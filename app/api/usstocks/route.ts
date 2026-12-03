import { NextResponse } from "next/server";

export const revalidate = 0;

// 美股科技股：18 只龙头，用 TradingView 公开报价（scanner symbol 接口，无需 Key）。
// 名单固定写死，与数据终端一致。约每 60 秒刷新一次，属快速轮询而非逐秒推送。
// nameZh 是中文名（中文模式显示），nameEn 是 Yahoo longName 的真实英文公司名
// （英文模式显示，2026-12-03 实测核对；TradingView 的 name 字段只返回代码本身，没有公司名）。
const STOCKS: { symbol: string; exchange: string; nameZh: string; nameEn: string }[] = [
  { symbol: "AAPL", exchange: "NASDAQ", nameZh: "苹果", nameEn: "Apple Inc." },
  { symbol: "NVDA", exchange: "NASDAQ", nameZh: "英伟达", nameEn: "NVIDIA Corporation" },
  { symbol: "GOOGL", exchange: "NASDAQ", nameZh: "谷歌", nameEn: "Alphabet Inc." },
  { symbol: "MSFT", exchange: "NASDAQ", nameZh: "微软", nameEn: "Microsoft Corporation" },
  { symbol: "AMZN", exchange: "NASDAQ", nameZh: "亚马逊", nameEn: "Amazon.com, Inc." },
  { symbol: "TSM", exchange: "NYSE", nameZh: "台积电", nameEn: "Taiwan Semiconductor Manufacturing Company Limited" },
  { symbol: "TSLA", exchange: "NASDAQ", nameZh: "特斯拉", nameEn: "Tesla, Inc." },
  { symbol: "META", exchange: "NASDAQ", nameZh: "Meta", nameEn: "Meta Platforms, Inc." },
  { symbol: "AVGO", exchange: "NASDAQ", nameZh: "博通", nameEn: "Broadcom Inc." },
  { symbol: "MU", exchange: "NASDAQ", nameZh: "美光科技", nameEn: "Micron Technology, Inc." },
  { symbol: "AMD", exchange: "NASDAQ", nameZh: "超威半导体", nameEn: "Advanced Micro Devices, Inc." },
  { symbol: "ASML", exchange: "NASDAQ", nameZh: "阿斯麦", nameEn: "ASML Holding N.V." },
  { symbol: "PLTR", exchange: "NASDAQ", nameZh: "Palantir", nameEn: "Palantir Technologies Inc." },
  { symbol: "INTC", exchange: "NASDAQ", nameZh: "英特尔", nameEn: "Intel Corporation" },
  { symbol: "NFLX", exchange: "NASDAQ", nameZh: "奈飞", nameEn: "Netflix, Inc." },
  { symbol: "ARM", exchange: "NASDAQ", nameZh: "Arm", nameEn: "Arm Holdings plc" },
  { symbol: "QCOM", exchange: "NASDAQ", nameZh: "高通", nameEn: "QUALCOMM Incorporated" },
  { symbol: "SMCI", exchange: "NASDAQ", nameZh: "超微电脑", nameEn: "Super Micro Computer, Inc." },
];

type StockRow = {
  symbol: string;
  name: string;
  nameEn: string;
  price: number;
  changePercent: number;
  open: number;
  high: number;
  low: number;
  volume: number;
  marketCap: number | null;
};

async function fetchOne(s: { symbol: string; exchange: string; nameZh: string; nameEn: string }): Promise<StockRow | null> {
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
      nameEn: s.nameEn,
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
  // 性能：行情 30 秒缓存，重复访问命中 CDN（~0.1s），上游只在缓存过期时才拉。
  return NextResponse.json(
    { asOf: new Date().toISOString(), source: "TradingView 公开报价", items: stocks, missing },
    { headers: { "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60" } },
  );
}
