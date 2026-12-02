// K 线代理：BTC/ETH K 线图与风险管理回测原来直接在浏览器请求
// api.binance.com，国内不翻墙打不开；改走服务端经 data-api.binance.vision
// 拉取，浏览器只请求本站接口。
import { NextResponse } from "next/server";

export const revalidate = 0;

const INTERVALS = new Set(["1m", "5m", "15m", "1h", "4h", "1d", "1w", "1M"]);

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const symbol = (searchParams.get("symbol") ?? "").toUpperCase();
  const interval = searchParams.get("interval") ?? "1d";
  const limit = Math.max(1, Math.min(1000, Number(searchParams.get("limit") ?? 90) || 90));
  if (!/^[A-Z0-9]{3,20}$/.test(symbol) || !symbol.endsWith("USDT") || !INTERVALS.has(interval)) {
    return NextResponse.json({ error: "参数不正确" }, { status: 400 });
  }
  try {
    const r = await fetch(
      `https://data-api.binance.vision/api/v3/klines?symbol=${symbol}&interval=${interval}&limit=${limit}`,
      { cache: "no-store", signal: AbortSignal.timeout(10000) },
    );
    if (!r.ok) throw new Error(`Binance returned ${r.status}`);
    const data = await r.json();
    return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "K 线数据暂不可用" }, { status: 502 });
  }
}
