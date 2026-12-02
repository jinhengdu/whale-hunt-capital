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
    return NextResponse.json(rows,{headers:{"Cache-Control":"no-store"}});
  }catch{
    return NextResponse.json({error:"Market data temporarily unavailable"},{status:502});
  }
}