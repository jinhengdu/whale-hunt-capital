import { NextResponse } from "next/server";
import {
  quoteStatus,
  roundPct,
  roundPrice,
  worstStatus,
  type MarketQuote,
} from "@/lib/market/normalize";

export const revalidate = 0;

// Binance 24h 行情：只拉成交额前 ~120 的 USDT 现货对，按 24h 成交额排行前 100 返回。
// 之前是下载整个 1.9MB 全市场列表再筛选（782 个 USDT 对），首字节 1 秒+、总耗时 2–4 秒。
// 现在用 Binance ticker/24hr 的 symbols 参数只取需要的对（约 68KB），快一个量级。
// 名单是 2026-12-03 按 quoteVolume 取的前 120（留 20 个缓冲，覆盖前 100 的轮换）。
// 若某 symbol 下线导致批量请求失败，回退到全量拉取，保证接口不断。
// 剔除稳定币对（USDC/FDUSD 等），只留有价格发现意义的交易对。
const STABLE_BASES = new Set([
  "USDC", "FDUSD", "TUSD", "USDP", "DAI", "AEUR", "EUR", "GBP",
  "BRL", "TRY", "BUSD", "UST", "USD1", "BFUSD",
]);

// 2026-12-03 按 24h 成交额（quoteVolume）取的前 120 个 USDT 对。
const TOP_SYMBOLS: string[] = [
  "BTCUSDT", "ETHUSDT", "SOLUSDT", "NEARUSDT", "ZECUSDT", "XRPUSDT",
  "SOXLBUSDT", "BNBUSDT", "RLUSDUSDT", "MEMEUSDT", "HYPEUSDT", "NVDABUSDT",
  "PEPEUSDT", "MUBUSDT", "DOGEUSDT", "UNIUSDT", "TRXUSDT", "UUSDT",
  "MARSCOINUSDT", "ENAUSDT", "MONUSDT", "ANTBUSDT", "RWUSDUSDT", "ADAUSDT",
  "LTCUSDT", "SUIUSDT", "TAOUSDT", "MSTRBUSDT", "LINKUSDT", "WLFIUSDT",
  "CRCLBUSDT", "GRAMUSDT", "XUSDUSDT", "WBTCUSDT", "TRUMPUSDT", "SNDKBUSDT",
  "SPCXBUSDT", "XAUTUSDT", "SAHARAUSDT", "SOXSBUSDT", "RAREUSDT", "VANAUSDT",
  "KORUBUSDT", "APEUSDT", "QNTUSDT", "ZROUSDT", "WLDUSDT", "PARTIUSDT",
  "SKHYBUSDT", "AAVEUSDT", "PAXGUSDT", "PUMPUSDT", "ANIMEUSDT", "FILUSDT",
  "SNXXBUSDT", "AVAXUSDT", "MMTUSDT", "BARDUSDT", "INJUSDT", "EULUSDT",
  "HBARUSDT", "FETUSDT", "STRKUSDT", "NIGHTUSDT", "ASTERUSDT", "PNUTUSDT",
  "XLMUSDT", "GOOGLBUSDT", "ATUSDT", "牛来USDT", "QQQBUSDT", "ARBUSDT",
  "SOPHUSDT", "NBISBUSDT", "SENTUSDT", "DOGSUSDT", "INTCBUSDT", "TIAUSDT",
  "RESOLVUSDT", "BCHUSDT", "ONDOUSDT", "ICPUSDT", "AEROUSDT", "MRVLBUSDT",
  "PORTALUSDT", "TQQQBUSDT", "MUBARAKUSDT", "REUSDT", "FFUSDT", "AMPUSDT",
  "OPUSDT", "SPKUSDT", "SXTUSDT", "VIRTUALUSDT", "NEIROUSDT", "PENDLEUSDT",
  "DOTUSDT", "ALGOUSDT", "ETHFIUSDT", "EIGENUSDT", "BREVUSDT", "YBUSDT",
  "INITUSDT", "ORDIUSDT", "JSTUSDT", "RAYUSDT", "BOMEUSDT", "DODOUSDT",
  "AMZNBUSDT", "DASHUSDT", "APTUSDT", "SHIBUSDT", "TRBUSDT", "PENGUUSDT",
  "XPLUSDT", "LITEBUSDT", "REZUSDT", "LUNCUSDT", "1000CHEEMSUSDT", "CHIPUSDT",
];

type Row = MarketQuote & {
  base: string;
  changePercent: number;
  high: number;
  low: number;
  volume: number;
  quoteVolume: number;
};

function toRows(all: unknown, fetchedAt: Date): Row[] {
  return (Array.isArray(all) ? all : [])
    .filter(
      (d): d is Record<string, string> =>
        !!d && typeof d === "object" && typeof (d as Record<string, unknown>).symbol === "string",
    )
    .filter((d) => {
      const s = d.symbol;
      return s.endsWith("USDT") && !STABLE_BASES.has(s.slice(0, -4));
    })
    .map((d) => {
      // marketTime：Binance 的 closeTime（24h 窗口内最后一笔成交时间），24 小时交易无收盘概念。
      const closeTime = Number(d.closeTime);
      const marketTime = Number.isFinite(closeTime) && closeTime > 0 ? new Date(closeTime).toISOString() : null;
      const price = roundPrice(Number(d.lastPrice) || 0);
      const changePercent = roundPct(Number(d.priceChangePercent) || 0);
      return {
        symbol: d.symbol,
        base: d.symbol.slice(0, -4),
        price,
        changePercent,
        change24h: changePercent,
        currency: "USDT",
        source: "Binance",
        marketTime,
        fetchedAt: fetchedAt.toISOString(),
        status: quoteStatus(marketTime, fetchedAt, "binance"),
        high: roundPrice(Number(d.highPrice) || 0),
        low: roundPrice(Number(d.lowPrice) || 0),
        volume: Math.round(Number(d.volume) || 0),
        quoteVolume: Math.round(Number(d.quoteVolume) || 0),
      };
    })
    .sort((a, b) => b.quoteVolume - a.quoteVolume)
    .slice(0, 100);
}

export async function GET() {
  const fetchedAt = new Date();
  try {
    // 主路径：只拉前 120 个对（symbols 参数），约 68KB。
    const params = new URLSearchParams({ symbols: JSON.stringify(TOP_SYMBOLS) });
    let r = await fetch(`https://data-api.binance.vision/api/v3/ticker/24hr?${params}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(12000),
    });
    let all: unknown = null;
    if (r.ok) {
      all = await r.json();
    } else {
      // 回退：某 symbol 下线等原因导致批量请求失败时，拉全量（旧行为），接口不断。
      r = await fetch("https://data-api.binance.vision/api/v3/ticker/24hr", {
        cache: "no-store",
        signal: AbortSignal.timeout(12000),
      });
      if (!r.ok) throw new Error(`Binance returned ${r.status}`);
      all = await r.json();
    }
    const rows = toRows(all, fetchedAt);
    // 性能：行情 30 秒缓存，重复访问命中 CDN（~0.1s），上游只在缓存过期时才拉。
    return NextResponse.json(
      {
        asOf: fetchedAt.toISOString(),
        fetchedAt: fetchedAt.toISOString(),
        source: "Binance",
        status: worstStatus(rows.map((x) => x.status)),
        count: rows.length,
        items: rows,
      },
      { headers: { "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60" } },
    );
  } catch {
    return NextResponse.json(
      { error: "Crypto 行情暂不可用", fetchedAt: fetchedAt.toISOString(), status: "ERROR" },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }
}
