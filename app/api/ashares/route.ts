import { NextResponse } from "next/server";
import {
  isCloseQuote,
  quoteStatus,
  roundPct,
  roundPrice,
  worstStatus,
  type MarketQuote,
  type MarketStatus,
} from "@/lib/market/normalize";

export const revalidate = 0;

// A 股行情：新浪财经公开接口 hq.sinajs.cn（需带 Referer 请求头；返回 GBK 编码）。
// 指数 + 20 只蓝筹样本池；涨幅榜/跌幅榜/成交额榜基于该样本池计算（页面上如实注明）。
const INDICES: { code: string; name: string }[] = [
  { code: "sh000001", name: "上证指数" },
  { code: "sz399001", name: "深证成指" },
  { code: "sz399006", name: "创业板指" },
  { code: "sh000300", name: "沪深300" },
];

const POOL: { code: string; name: string }[] = [
  { code: "sh600519", name: "贵州茅台" },
  { code: "sh601318", name: "中国平安" },
  { code: "sh600036", name: "招商银行" },
  { code: "sz300750", name: "宁德时代" },
  { code: "sh600900", name: "长江电力" },
  { code: "sz000858", name: "五粮液" },
  { code: "sz002594", name: "比亚迪" },
  { code: "sh600941", name: "中国移动" },
  { code: "sh601857", name: "中国石油" },
  { code: "sh601988", name: "中国银行" },
  { code: "sh600276", name: "恒瑞医药" },
  { code: "sz000333", name: "美的集团" },
  { code: "sz000651", name: "格力电器" },
  { code: "sh600887", name: "伊利股份" },
  { code: "sz002415", name: "海康威视" },
  { code: "sh601888", name: "中国中免" },
  { code: "sz000002", name: "万科A" },
  { code: "sh600104", name: "上汽集团" },
  { code: "sh600030", name: "中信证券" },
  { code: "sz000001", name: "平安银行" },
];

type Quote = MarketQuote & {
  code: string;
  name: string;
  prevClose: number;
  change: number;
  changePercent: number;
  open: number;
  high: number;
  low: number;
  volume: number;
  amount: number;
  date: string;
  time: string;
};

function decodeGb(text: ArrayBuffer): string {
  try {
    return new TextDecoder("gbk").decode(text);
  } catch {
    return new TextDecoder().decode(text);
  }
}

export async function GET() {
  const fetchedAt = new Date();
  try {
    const codes = [...INDICES, ...POOL].map((x) => x.code);
    const r = await fetch(`https://hq.sinajs.cn/list=${codes.join(",")}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
      headers: {
        Referer: "http://finance.sina.com.cn",
        "User-Agent": "Mozilla/5.0",
      },
    });
    if (!r.ok) throw new Error(`Sina returned ${r.status}`);
    const text = decodeGb(await r.arrayBuffer());
    const map = new Map<string, Quote>();
    const re = /var hq_str_(\w+)="([^"]*)"/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      const code = m[1];
      const f = m[2].split(",");
      if (f.length < 10) continue;
      const name =
        [...INDICES, ...POOL].find((x) => x.code === code)?.name ?? f[0] ?? code;
      const prevClose = roundPrice(Number(f[2]) || 0);
      const price = roundPrice(Number(f[3]) || 0);
      if (!prevClose || !price) continue;
      const changePercent = roundPct(((price - prevClose) / prevClose) * 100);
      // marketTime：新浪自带行情日期/时间（北京时间），直接取用，不用获取时间冒充。
      const date = f[30] ?? "";
      const time = f[31] ?? "";
      let marketTime: string | null = null;
      if (/^\d{4}-\d{2}-\d{2}$/.test(date) && /^\d{2}:\d{2}:\d{2}$/.test(time)) {
        const t = Date.parse(`${date}T${time}+08:00`);
        if (Number.isFinite(t)) marketTime = new Date(t).toISOString();
      }
      const isClose = isCloseQuote(marketTime, fetchedAt, "cn");
      const status: MarketStatus = quoteStatus(marketTime, fetchedAt, "delayed", { isClose });
      map.set(code, {
        code,
        name,
        symbol: code.toUpperCase(),
        price,
        prevClose,
        change: roundPrice(price - prevClose),
        changePercent,
        change24h: changePercent,
        currency: "CNY",
        source: "新浪财经",
        marketTime,
        fetchedAt: fetchedAt.toISOString(),
        status,
        open: roundPrice(Number(f[1]) || 0),
        high: roundPrice(Number(f[4]) || 0),
        low: roundPrice(Number(f[5]) || 0),
        volume: Math.round(Number(f[8]) || 0),
        amount: Math.round(Number(f[9]) || 0),
        date,
        time,
      });
    }
    const indices = INDICES.map((x) => map.get(x.code)).filter((x): x is Quote => !!x);
    const stocks = POOL.map((x) => map.get(x.code)).filter((x): x is Quote => !!x);
    if (indices.length === 0 && stocks.length === 0) {
      throw new Error("empty");
    }
    const byChange = [...stocks].sort((a, b) => b.changePercent - a.changePercent);
    const byAmount = [...stocks].sort((a, b) => b.amount - a.amount);
    const all = [...indices, ...stocks];
    // 性能：行情 30 秒缓存，重复访问命中 CDN（~0.1s），上游只在缓存过期时才拉。
    return NextResponse.json(
      {
        asOf: fetchedAt.toISOString(),
        fetchedAt: fetchedAt.toISOString(),
        source: "新浪财经公开行情",
        status: worstStatus(all.map((x) => x.status)),
        indices,
        stocks,
        topGainers: byChange.slice(0, 5),
        topLosers: byChange.slice(-5).reverse(),
        topAmount: byAmount.slice(0, 5),
        rankingNote: "涨幅榜 / 跌幅榜 / 成交额榜基于站内 20 只蓝筹样本池计算，非全市场排名。",
      },
      { headers: { "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60" } },
    );
  } catch {
    return NextResponse.json(
      { error: "A 股行情暂不可用", fetchedAt: fetchedAt.toISOString(), status: "ERROR" },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }
}
