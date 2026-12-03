// 品种历史日线：详情页的数据源。
// crypto 走 Binance K 线（data-api.binance.vision，与 /api/klines 同源）；
// 全球品种 / 美股 / A 股走 Yahoo Finance chart 接口（v8，无需 Key）。
// 只返回真实数据；拿不到就 502，客户端显示暂无数据，绝不编造。
// 日线按需拉取，服务端缓存 5 分钟。
import { NextResponse } from "next/server";
import { resolveInstrument } from "@/lib/instruments";
import {
  isBarDateClose,
  quoteStatus,
  roundPct,
  roundPrice,
  type MarketStatus,
} from "@/lib/market/normalize";

export const revalidate = 0;

const RANGES = new Map<string, { yahoo: string; limit: number }>([
  ["1mo", { yahoo: "1mo", limit: 35 }],
  ["3mo", { yahoo: "3mo", limit: 100 }],
  ["6mo", { yahoo: "6mo", limit: 190 }],
  ["1y", { yahoo: "1y", limit: 370 }],
]);

type Bar = {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number | null;
};

// Wilder's RSI(14)：用收盘价序列计算。
function rsi14(closes: number[]): number | null {
  if (closes.length < 15) return null;
  let avgGain = 0;
  let avgLoss = 0;
  for (let i = 1; i <= 14; i++) {
    const d = closes[i] - closes[i - 1];
    if (d >= 0) avgGain += d;
    else avgLoss -= d;
  }
  avgGain /= 14;
  avgLoss /= 14;
  for (let i = 15; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1];
    avgGain = (avgGain * 13 + Math.max(d, 0)) / 14;
    avgLoss = (avgLoss * 13 + Math.max(-d, 0)) / 14;
  }
  if (avgLoss === 0) return 100;
  return Number((100 - 100 / (1 + avgGain / avgLoss)).toFixed(1));
}

type YahooMeta = {
  marketCap?: number | null;
  longName?: string | null;
};

async function fetchYahoo(
  yahoo: string,
  range: string,
): Promise<{ bars: Bar[]; meta: YahooMeta } | null> {
  try {
    const r = await fetch(
      `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahoo)}?range=${range}&interval=1d`,
      {
        cache: "no-store",
        signal: AbortSignal.timeout(10000),
        headers: { "User-Agent": "Mozilla/5.0" },
      },
    );
    if (!r.ok) return null;
    const d = await r.json();
    const result = d?.chart?.result?.[0];
    if (!result) return null;
    const timestamps: number[] = Array.isArray(result.timestamp) ? result.timestamp : [];
    const q = result?.indicators?.quote?.[0] ?? {};
    const opens: (number | null)[] = Array.isArray(q.open) ? q.open : [];
    const highs: (number | null)[] = Array.isArray(q.high) ? q.high : [];
    const lows: (number | null)[] = Array.isArray(q.low) ? q.low : [];
    const closes: (number | null)[] = Array.isArray(q.close) ? q.close : [];
    const volumes: (number | null)[] = Array.isArray(q.volume) ? q.volume : [];
    const bars: Bar[] = [];
    for (let i = 0; i < timestamps.length; i++) {
      const close = closes[i];
      if (typeof close !== "number" || !Number.isFinite(close)) continue;
      const o = opens[i];
      const h = highs[i];
      const l = lows[i];
      const open = typeof o === "number" ? o : close;
      const high = typeof h === "number" ? h : close;
      const low = typeof l === "number" ? l : close;
      bars.push({
        date: new Date(timestamps[i] * 1000).toISOString().slice(0, 10),
        open,
        high,
        low,
        close,
        volume: typeof volumes[i] === "number" ? volumes[i] : null,
      });
    }
    if (bars.length === 0) return null;
    const meta = result?.meta ?? {};
    return {
      bars,
      meta: {
        marketCap: typeof meta.marketCap === "number" ? meta.marketCap : null,
        longName:
          typeof meta.longName === "string"
            ? meta.longName
            : typeof meta.shortName === "string"
              ? meta.shortName
              : null,
      },
    };
  } catch {
    return null;
  }
}

async function fetchBinance(symbol: string, limit: number): Promise<Bar[] | null> {
  try {
    const r = await fetch(
      `https://data-api.binance.vision/api/v3/klines?symbol=${symbol}&interval=1d&limit=${limit}`,
      { cache: "no-store", signal: AbortSignal.timeout(10000) },
    );
    if (!r.ok) return null;
    const rows: unknown = await r.json();
    if (!Array.isArray(rows)) return null;
    const bars: Bar[] = rows
      .map((k) => {
        if (!Array.isArray(k) || k.length < 6) return null;
        return {
          date: new Date(Number(k[0])).toISOString().slice(0, 10),
          open: Number(k[1]),
          high: Number(k[2]),
          low: Number(k[3]),
          close: Number(k[4]),
          volume: Number(k[5]),
        } as Bar;
      })
      .filter((b): b is Bar => b !== null && [b.open, b.high, b.low, b.close].every(Number.isFinite));
    return bars.length > 0 ? bars : null;
  } catch {
    return null;
  }
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const slug = searchParams.get("slug") ?? "";
  const rangeKey = searchParams.get("range") ?? "3mo";
  const range = RANGES.get(rangeKey) ?? RANGES.get("3mo")!;
  const inst = resolveInstrument(slug);
  if (!inst) {
    return NextResponse.json({ error: "未找到该品种" }, { status: 404 });
  }

  let bars: Bar[] | null = null;
  let source = "";
  let name = inst.name;
  let marketCap: number | null = null;

  if (inst.kind === "crypto" && inst.binance) {
    bars = await fetchBinance(inst.binance, range.limit);
    source = "Binance";
  } else if (inst.yahoo) {
    const y = await fetchYahoo(inst.yahoo, range.yahoo);
    if (y) {
      bars = y.bars;
      source = "Yahoo Finance";
      // 全球品种不用 Yahoo 的 longName：GC=F/SI=F 的 longName 是期货合约名
      // （如 "Gold Feb 27"），不是品种名；本站用自己的干净名称（黄金/白银/美元指数等）。
      // 美股/A 股保留 longName（是真实公司名）。
      if (y.meta.longName && inst.kind !== "global") name = y.meta.longName;
      marketCap = y.meta.marketCap ?? null;
    }
  }

  if (!bars || bars.length === 0) {
    return NextResponse.json(
      { error: "该品种的历史数据暂不可用", fetchedAt: new Date().toISOString(), status: "ERROR" },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }

  const closes = bars.map((b) => b.close);
  const last = bars[bars.length - 1];
  const prevBar = bars.length > 1 ? bars[bars.length - 2] : null;
  // 注意：Yahoo 的 chartPreviousClose 是区间开始前的收盘价（不是昨日收盘），
  // 不能直接用；现价/昨收/今开/最高/最低一律从最后两根日线取，保证口径一致。
  // 精度统一（P0-3）：现价/昨收取整到 2 位小数后算涨跌，与 /api/overview 口径一致。
  const price = roundPrice(last.close);
  const prevClose = roundPrice(prevBar?.close ?? last.open);
  const change = roundPrice(price - prevClose);
  const changePercent = prevClose ? roundPct(((price - prevClose) / prevClose) * 100) : 0;

  // marketTime / status（P0-2）：crypto 的日线是进行中的当日 K 线，价格即实时，
  // marketTime 取获取时间；其余品种按最后一根日线的日期判收盘——当日且开盘中
  // 为盘中价（marketTime 取获取时间），否则为收盘价（marketTime 取日线日期）。
  const fetchedAt = new Date();
  let marketTime: string | null;
  let isClose = false;
  let status: MarketStatus;
  if (inst.kind === "crypto") {
    marketTime = fetchedAt.toISOString();
    status = quoteStatus(marketTime, fetchedAt, "binance");
  } else {
    const market: "us" | "cn" | "comex" =
      inst.kind === "ashares"
        ? "cn"
        : inst.kind === "usstocks"
          ? "us"
          : ["gold", "silver", "dxy"].includes(inst.slug)
            ? "comex"
            : "us";
    const barDateISO = new Date(`${last.date}T00:00:00Z`).toISOString();
    isClose = isBarDateClose(last.date, fetchedAt, market);
    marketTime = isClose ? barDateISO : fetchedAt.toISOString();
    status = quoteStatus(marketTime, fetchedAt, "delayed", { isClose });
  }

  return NextResponse.json(
    {
      slug: inst.slug,
      kind: inst.kind,
      symbol: inst.symbol,
      name,
      currency: inst.currency,
      price,
      change,
      changePercent,
      change24h: changePercent,
      source,
      marketTime,
      fetchedAt: fetchedAt.toISOString(),
      status,
      open: roundPrice(last.open),
      high: roundPrice(last.high),
      low: roundPrice(last.low),
      prevClose,
      // 指数类品种 Yahoo 返回成交量 0（无成交量概念），置 null 后页面显示 — 更诚实。
      volume: typeof last.volume === "number" && last.volume > 0 ? Math.round(last.volume) : null,
      marketCap,
      rsi: rsi14(closes),
      bars,
      asOf: fetchedAt.toISOString(),
    },
    { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=300" } },
  );
}
