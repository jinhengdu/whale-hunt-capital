import { NextResponse } from "next/server";
export const revalidate = 0;
export async function GET(){
  try{
    const symbols=["BTCUSDT","ETHUSDT"];
    const rows=await Promise.all(symbols.map(async symbol=>{
      const r=await fetch(`https://data-api.binance.vision/api/v3/ticker/24hr?symbol=${symbol}`,{cache:"no-store",signal:AbortSignal.timeout(8000)});
      if(!r.ok)throw new Error(`Binance returned ${r.status}`);
      const d=await r.json();
      return {symbol,price:d.lastPrice,change:d.priceChangePercent,volume:d.volume,eventTime:d.closeTime,source:"Binance Spot"};
    }));
    // 性能：ticker 快照 10 秒缓存（轮询已放宽到 15 秒，重复轮询命中 CDN）。
    return NextResponse.json(rows,{headers:{"Cache-Control":"public, s-maxage=10, stale-while-revalidate=10"}});
  }catch{
    return NextResponse.json({error:"Market data temporarily unavailable"},{status:502});
  }
}