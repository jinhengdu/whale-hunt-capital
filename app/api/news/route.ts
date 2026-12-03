import { NextResponse } from "next/server";

export const revalidate = 0;

// 市场新闻：新浪财经滚动新闻 + 东方财富快讯，合并去重、时间倒序。
// 不需要任何 Key。源不可达时返回诚实空态（error + 空列表），页面如实展示。
type Item = {
  title: string;
  url: string;
  time: string;
  source: string;
  category: string;
};

const CATEGORY_RULES: { name: string; re: RegExp }[] = [
  { name: "加密", re: /比特币|以太坊|\bBTC\b|\bETH\b|加密|虚拟货币|数字货币|币安|稳定币|区块链/ },
  { name: "贵金属", re: /黄金|白银|金价|银价|现货金|现货银|金银|COMEX|沪金|沪银/ },
  { name: "A股", re: /A股|沪指|深成指|创业板|上证|深证|北交所|科创板|沪深|两市/ },
  { name: "全球股市", re: /美股|纳指|标普|道指|日经|恒生|欧股|港股|亚太股市|纳斯达克/ },
  { name: "宏观政策", re: /美联储|FOMC|降息|加息|央行|CPI|PCE|非农|GDP|通胀|货币政策|财政部|发改委|利率/ },
];

function classify(title: string): string {
  for (const r of CATEGORY_RULES) {
    if (r.re.test(title)) return r.name;
  }
  return "市场综合";
}

function normTitle(t: string): string {
  return t.replace(/[\s　·•\-—_]+/g, "").toLowerCase();
}

async function fetchSina(): Promise<Item[]> {
  try {
    const r = await fetch("https://feed.sina.com.cn/api/roll/get?pageid=153&lid=2511&num=40&page=1", {
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
      headers: { "User-Agent": "Mozilla/5.0" },
    });
    if (!r.ok) return [];
    const d = await r.json();
    const arr = d?.result?.data;
    if (!Array.isArray(arr)) return [];
    return arr
      .filter((x: { title?: string; url?: string }) => x?.title && x?.url)
      .map((x: { title: string; url: string; ctime?: number | string; time?: string }) => {
        // ctime 是字符串秒级时间戳（如 "1760757032"），也可能是数字
        const sec = typeof x.ctime === "number" ? x.ctime : Number(x.ctime);
        const ts = Number.isFinite(sec) && sec > 0 ? sec * 1000 : Date.parse(x.time ?? "") || Date.now();
        return {
          title: x.title,
          url: x.url,
          time: new Date(ts).toISOString(),
          source: "新浪财经",
          category: classify(x.title),
        };
      });
  } catch {
    return [];
  }
}

async function fetchEastmoney(): Promise<Item[]> {
  try {
    const trace = `whc${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
    const r = await fetch(
      `https://np-weblist.eastmoney.com/comm/web/getFastNews?client=web&biz=web&req_trace=${trace}&_=${Date.now()}`,
      {
        cache: "no-store",
        signal: AbortSignal.timeout(10000),
        headers: { "User-Agent": "Mozilla/5.0", Referer: "https://quote.eastmoney.com/" },
      },
    );
    if (!r.ok) return [];
    const d = await r.json();
    const arr = d?.data;
    if (!Array.isArray(arr)) return [];
    return arr
      .filter((x: { title?: string; url?: string }) => x?.title && x?.url)
      .map((x: { title: string; url: string; showTime?: string }) => {
        const ts = Date.parse((x.showTime ?? "").replace(" ", "T") + "+08:00") || Date.now();
        return {
          title: x.title,
          url: x.url,
          time: new Date(ts).toISOString(),
          source: "东方财富",
          category: classify(x.title),
        };
      });
  } catch {
    return [];
  }
}

export async function GET() {
  // 性能：新闻几分钟才更新一次，120 秒缓存；两个源各 6 秒封顶——
  // 慢的那个超时就跳过、不等它，取先回来的那个（新浪主源、东财兜底）。
  const withTimeout = <T,>(p: Promise<T>, ms: number, fallback: T): Promise<T> =>
    Promise.race([
      p,
      new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms)),
    ]);
  const [a, b] = await Promise.all([
    withTimeout(fetchSina(), 6000, [] as Item[]),
    withTimeout(fetchEastmoney(), 6000, [] as Item[]),
  ]);
  const seen = new Set<string>();
  const items = [...a, ...b]
    .filter((x) => {
      const k = normTitle(x.title);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .sort((x, y) => new Date(y.time).getTime() - new Date(x.time).getTime())
    .slice(0, 100);
  const sources = [...new Set(items.map((x) => x.source))];
  if (items.length === 0) {
    return NextResponse.json(
      { asOf: new Date().toISOString(), items: [], sources: [], error: "新闻源暂不可达" },
      { status: 502 },
    );
  }
  return NextResponse.json(
    { asOf: new Date().toISOString(), items, sources },
    // 性能：新闻 120 秒缓存，重复访问命中 CDN（~0.1s）。
    { headers: { "Cache-Control": "public, s-maxage=120, stale-while-revalidate=120" } },
  );
}
