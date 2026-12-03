import { NextResponse } from "next/server";
import {
  isCloseQuote,
  isUsMarketOpen,
  lastUsCloseISO,
  quoteStatus,
  roundPct,
  roundPrice,
  worstStatus,
  type MarketQuote,
  type MarketStatus,
} from "@/lib/market/normalize";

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

type StockRow = MarketQuote & {
  name: string;
  nameEn: string;
  changePercent: number | null;
  open: number | null;
  high: number | null;
  low: number | null;
  volume: number | null;
  marketCap: number | null;
};

async function fetchOne(
  s: { symbol: string; exchange: string; nameZh: string; nameEn: string },
  fetchedAt: Date,
): Promise<StockRow> {
  const errorRow: StockRow = {
    symbol: s.symbol,
    name: s.nameZh,
    nameEn: s.nameEn,
    price: null,
    changePercent: null,
    change24h: null,
    currency: "USD",
    source: "TradingView",
    marketTime: null,
    fetchedAt: fetchedAt.toISOString(),
    status: "ERROR",
    open: null,
    high: null,
    low: null,
    volume: null,
    marketCap: null,
  };
  try {
    const url =
      `https://scanner.tradingview.com/symbol?symbol=${s.exchange}:${s.symbol}` +
      `&fields=name,close,change,open,high,low,volume,market_cap_basic`;
    const r = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
      headers: { "User-Agent": "Mozilla/5.0" },
    });
    if (!r.ok) return errorRow;
    const d = await r.json();
    if (typeof d?.close !== "number") return errorRow;
    const price = roundPrice(d.close);
    if (!Number.isFinite(price)) return errorRow;
    const changePercent = roundPct(typeof d.change === "number" ? d.change : 0);
    // TradingView 不返回时间戳：盘中 marketTime 取获取时间（报价即最新），
    // 休市时取最近一次收盘时间（16:00 美东），状态按收盘价口径判。
    const open = isUsMarketOpen(fetchedAt);
    const marketTime = open ? fetchedAt.toISOString() : lastUsCloseISO(fetchedAt);
    const isClose = isCloseQuote(marketTime, fetchedAt, "us");
    const status: MarketStatus = quoteStatus(marketTime, fetchedAt, "delayed", { isClose });
    return {
      symbol: s.symbol,
      name: s.nameZh,
      nameEn: s.nameEn,
      price,
      changePercent,
      change24h: changePercent,
      currency: "USD",
      source: "TradingView",
      marketTime,
      fetchedAt: fetchedAt.toISOString(),
      status,
      open: typeof d.open === "number" ? roundPrice(d.open) : price,
      high: typeof d.high === "number" ? roundPrice(d.high) : price,
      low: typeof d.low === "number" ? roundPrice(d.low) : price,
      volume: typeof d.volume === "number" ? Math.round(d.volume) : null,
      marketCap: typeof d.market_cap_basic === "number" ? Math.round(d.market_cap_basic) : null,
    };
  } catch {
    return errorRow;
  }
}

export async function GET() {
  const fetchedAt = new Date();
  const stocks = await Promise.all(STOCKS.map((s) => fetchOne(s, fetchedAt)));
  const ok = stocks.filter((x) => x.status !== "ERROR");
  if (ok.length === 0) {
    return NextResponse.json(
      { error: "美股科技股行情暂不可用", fetchedAt: fetchedAt.toISOString(), status: "ERROR" },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }
  const missing = stocks.filter((x) => x.status === "ERROR").map((x) => x.symbol);
  // 性能：行情 30 秒缓存，重复访问命中 CDN（~0.1s），上游只在缓存过期时才拉。
  return NextResponse.json(
    {
      asOf: fetchedAt.toISOString(),
      fetchedAt: fetchedAt.toISOString(),
      source: "TradingView 公开报价",
      status: worstStatus(stocks.map((x) => x.status)),
      items: stocks,
      missing,
    },
    { headers: { "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60" } },
  );
}
