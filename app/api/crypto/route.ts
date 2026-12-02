import { NextResponse } from "next/server";

export const revalidate = 0;

// Binance 全市场 24h 行情：取全部 USDT 现货对，按 24h 成交额排行前 100。
// 剔除稳定币对（USDC/FDUSD 等），只留有价格发现意义的交易对。
const STABLE_BASES = new Set([
  "USDC", "FDUSD", "TUSD", "USDP", "DAI", "AEUR", "EUR", "GBP",
  "BRL", "TRY", "BUSD", "UST", "USD1", "BFUSD",
]);

type Row = {
  symbol: string;
  base: string;
  price: number;
  changePercent: number;
  high: number;
  low: number;
  volume: number;
  quoteVolume: number;
};

export async function GET() {
  try {
    const r = await fetch("https://data-api.binance.vision/api/v3/ticker/24hr", {
      cache: "no-store",
      signal: AbortSignal.timeout(12000),
    });
    if (!r.ok) throw new Error(`Binance returned ${r.status}`);
    const all: unknown = await r.json();
    const rows: Row[] = (Array.isArray(all) ? all : [])
      .filter(
        (d): d is Record<string, string> =>
          !!d && typeof d === "object" && typeof (d as Record<string, unknown>).symbol === "string",
      )
      .filter((d) => {
        const s = d.symbol;
        return s.endsWith("USDT") && !STABLE_BASES.has(s.slice(0, -4));
      })
      .map((d) => ({
        symbol: d.symbol,
        base: d.symbol.slice(0, -4),
        price: Number(d.lastPrice) || 0,
        changePercent: Number(d.priceChangePercent) || 0,
        high: Number(d.highPrice) || 0,
        low: Number(d.lowPrice) || 0,
        volume: Number(d.volume) || 0,
        quoteVolume: Number(d.quoteVolume) || 0,
      }))
      .sort((a, b) => b.quoteVolume - a.quoteVolume)
      .slice(0, 100);
    return NextResponse.json(
      { asOf: new Date().toISOString(), count: rows.length, items: rows },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json({ error: "Crypto 行情暂不可用" }, { status: 502 });
  }
}
