import { NextResponse } from "next/server";
import {
  quoteStatus,
  roundPct,
  roundPrice,
  type MarketQuote,
  type MarketStatus,
} from "@/lib/market/normalize";

export const revalidate = 0;

// 顶栏 ticker 快照：BTC/ETH 的 Binance 24h 行情。
// P0-3：价格/涨跌/成交量返回数值（之前是字符串 "58736.00000000"），
// 加 marketTime（Binance closeTime，最后一笔成交时间）/ fetchedAt / status / change24h。
// P0-3：任一币种失败只标该币种 ERROR，不再整体 502；两个都失败才 502。
export async function GET() {
  const fetchedAt = new Date();
  const symbols = ["BTCUSDT", "ETHUSDT"];
  const rows: (MarketQuote & {
    change: number | null;
    volume: number | null;
    eventTime: string | null;
  })[] = await Promise.all(
    symbols.map(async (symbol) => {
      const errorRow = {
        symbol,
        price: null,
        change: null,
        change24h: null,
        volume: null,
        eventTime: null,
        currency: "USDT",
        source: "Binance Spot",
        marketTime: null,
        fetchedAt: fetchedAt.toISOString(),
        status: "ERROR" as MarketStatus,
      };
      try {
        const r = await fetch(`https://data-api.binance.vision/api/v3/ticker/24hr?symbol=${symbol}`, {
          cache: "no-store",
          signal: AbortSignal.timeout(8000),
        });
        if (!r.ok) return errorRow;
        const d = await r.json();
        const price = roundPrice(Number(d.lastPrice));
        if (!Number.isFinite(price)) return errorRow;
        const change = roundPct(Number(d.priceChangePercent));
        const closeTime = Number(d.closeTime);
        const marketTime =
          Number.isFinite(closeTime) && closeTime > 0 ? new Date(closeTime).toISOString() : null;
        return {
          symbol,
          price,
          change: Number.isFinite(change) ? change : null,
          change24h: Number.isFinite(change) ? change : null,
          volume: Number.isFinite(Number(d.volume)) ? Math.round(Number(d.volume)) : null,
          eventTime: marketTime,
          currency: "USDT",
          source: "Binance Spot",
          marketTime,
          fetchedAt: fetchedAt.toISOString(),
          status: quoteStatus(marketTime, fetchedAt, "binance"),
        };
      } catch {
        return errorRow;
      }
    }),
  );
  const ok = rows.filter((x) => x.status !== "ERROR");
  if (ok.length === 0) {
    return NextResponse.json(
      { error: "Market data temporarily unavailable", fetchedAt: fetchedAt.toISOString(), status: "ERROR" },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }
  // 性能：ticker 快照 10 秒缓存（轮询已放宽到 15 秒，重复轮询命中 CDN）。
  return NextResponse.json(rows, {
    headers: { "Cache-Control": "public, s-maxage=10, stale-while-revalidate=10" },
  });
}
