import { NextResponse} from "next/server";

export const revalidate = 0;

// 市场新闻：新浪财经 + 东方财富（中国）+ CNBC / BBC / MarketWatch 全球 RSS
// + NewsAPI 全球头条（路透、美联社、彭博等聚合源）。全部按发布时间混排，
// 不按来源分区；每条标清原始发布方、发布时间与本系统抓取时间。
//
// 去重：先按发布时间升序，同一标题只保留最早发布的那条（"最早发布优先"，
// 不是"新浪优先"），再按时间倒序展示。
// 新鲜度：只保留 48 小时内的新闻（FRESH_HOURS），旧闻直接丢弃；时间无法
// 解析的条目直接丢弃，不拿抓取时间冒充发布时间。
// 降级：任一源失败只影响该源，其他源正常返回；全部源失败才返回 502。
// NewsAPI 免费版每天 100 次：服务端内存缓存 60 分钟（NEWSAPI_TTL_MS），
// 额度耗尽（429）后 6 小时内不再调用，自动降级到 RSS + 新浪/东财。
// 不需要 NewsAPI Key 也能跑（无 Key 时跳过该源）；Key 只在服务端
// process.env 读取，绝不进前端、不写代码、不写日志。
type Item = {
title: string;
url: string;
time: string; // 发布时间（ISO）
fetchedAt: string; // 本系统抓取时间（ISO）
source: string; // 原始发布方
category: string;
};

const FRESH_HOURS = 48;
const FRESH_MS = FRESH_HOURS * 60 * 60 * 1000;
const FUTURE_SKEW_MS = 60 * 60 * 1000; // 发布时间比现在超前 1 小时以上视为异常，丢弃

const CATEGORY_RULES: { name: string; re: RegExp}[] = [
{ name: "加密", re: /比特币|以太坊|\bBTC\b|\bETH\b|加密|虚拟货币|数字货币|币安|稳定币|区块链|bitcoin|ethereum|\bcryptocurrency\b|crypto|blockchain|stablecoin/i},
{ name: "贵金属", re: /黄金|白银|金价|银价|现货金|现货银|金银|COMEX|沪金|沪银|\bgold\b|\bsilver\b|bullion/i},
{ name: "A股", re: /A股|沪指|深成指|创业板|上证|深证|北交所|科创板|沪深|两市|A-share|Shanghai Composite|Shenzhen|ChiNext|STAR Market/i},
{ name: "全球股市", re: /美股|纳指|标普|道指|日经|恒生|欧股|港股|亚太股市|纳斯达克|\bstocks?\b|Nasdaq|S&P 500|Dow Jones|Nikkei|Hang Seng|FTSE|equities|Wall Street|\binvest\w*\b|\bshares?\b|earnings|revenue|\bprofit\b|\bIPO\b/i},
{ name: "宏观政策", re: /美联储|FOMC|降息|加息|央行|CPI|PCE|非农|GDP|通胀|货币政策|财政部|发改委|利率|Federal Reserve|central bank|rate cut|rate hike|nonfarm|payrolls|inflation|interest rate|Treasury|\boil\b|petrol|crude|\benergy\b|jobs|employment|unemployment|wages/i},
];

function classify(title: string): string {
for (const r of CATEGORY_RULES) {
if (r.re.test(title)) return r.name;
}
return "市场综合";
}

function normTitle(t: string): string {
return t.replace(/[\s　·•\-—_.,;:!?'"“”‘’()（）[\]]+/g, "").toLowerCase();
}

async function fetchSina(): Promise<Item[]> {
const fetchedAt = new Date().toISOString();
try {
const r = await fetch("https://feed.sina.com.cn/api/roll/get?pageid=153&lid=2511&num=40&page=1", {
cache: "no-store",
signal: AbortSignal.timeout(10000),
headers: { "User-Agent": "Mozilla/5.0"},
});
if (!r.ok) return [];
const d = await r.json();
const arr = d?.result?.data;
if (!Array.isArray(arr)) return [];
const out: Item[] = [];
for (const x of arr as { title?: string; url?: string; ctime?: number | string; time?: string}[]) {
if (!x?.title ||!x?.url) continue;
// ctime 是字符串秒级时间戳（如 "1760757032"），也可能是数字；
// 时间无法解析的条目直接丢弃，不拿抓取时间冒充发布时间。
const sec = typeof x.ctime === "number"? x.ctime: Number(x.ctime);
const ts = Number.isFinite(sec) && sec > 0? sec * 1000: Date.parse(x.time?? "");
if (!Number.isFinite(ts) || ts <= 0) continue;
out.push({
title: x.title,
url: x.url,
time: new Date(ts).toISOString(),
fetchedAt,
source: "新浪财经",
category: classify(x.title),
});
}
return out;
} catch {
return [];
}
}

async function fetchEastmoney(): Promise<Item[]> {
const fetchedAt = new Date().toISOString();
try {
const trace = `whc${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
const r = await fetch(
`https://np-weblist.eastmoney.com/comm/web/getFastNews?client=web&biz=web&req_trace=${trace}&_=${Date.now()}`,
{
cache: "no-store",
signal: AbortSignal.timeout(10000),
headers: { "User-Agent": "Mozilla/5.0", Referer: "https://quote.eastmoney.com/"},
},
);
if (!r.ok) return [];
const d = await r.json();
const arr = d?.data;
if (!Array.isArray(arr)) return [];
const out: Item[] = [];
for (const x of arr as { title?: string; url?: string; showTime?: string}[]) {
if (!x?.title ||!x?.url) continue;
const ts = Date.parse((x.showTime?? "").replace(" ", "T") + "+08:00");
if (!Number.isFinite(ts) || ts <= 0) continue;
out.push({
title: x.title,
url: x.url,
time: new Date(ts).toISOString(),
fetchedAt,
source: "东方财富",
category: classify(x.title),
});
}
return out;
} catch {
return [];
}
}

// ---------- 全球免费 RSS（直接拉取，无需 Key） ----------
// 实测可达（2026-12-03）：CNBC Finance、BBC Business、MarketWatch Top Stories。
// 路透社 / 美联社直连 RSS 被 Cloudflare 机器人拦截（401/403），雅虎财经 RSS
// 已下线（404/403）；这两家改由 NewsAPI 覆盖（见 fetchNewsApi）。

function decodeEntities(s: string): string {
return s
.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
.replace(/&#x([0-9a-fA-F]+);/g, (_, h) => {
const n = parseInt(h, 16);
return Number.isFinite(n)? String.fromCodePoint(n): "";
})
.replace(/&#(\d+);/g, (_, d) => {
const n = parseInt(d, 10);
return Number.isFinite(n)? String.fromCodePoint(n): "";
})
.replace(/&apos;/g, "'")
.replace(/&quot;/g, '"')
.replace(/&lt;/g, "<")
.replace(/&gt;/g, ">")
.replace(/&amp;/g, "&");
}

function parseRss(xml: string, source: string, fetchedAt: string): Item[] {
const items: Item[] = [];
const blocks = xml.match(/<item>[\s\S]*?<\/item>/g)?? [];
for (const b of blocks) {
const pick = (tag: string): string | null => {
const m = b.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`));
return m? decodeEntities(m[1]).trim(): null;
};
const title = pick("title");
// <link> 可能是文本，也可能是 <link href="..." />（Atom 风格）
let link = pick("link");
if (!link) {
const lm = b.match(/<link\s[^>]*href="([^"]+)"/);
link = lm? decodeEntities(lm[1]): null;
}
const pub = pick("pubDate")?? pick("dc:date")?? pick("updated");
if (!title ||!link ||!pub) continue;
const ts = Date.parse(pub);
if (!Number.isFinite(ts) || ts <= 0) continue;
items.push({ title, url: link, time: new Date(ts).toISOString(), fetchedAt, source, category: classify(title)});
}
return items;
}

async function fetchRss(url: string, source: string): Promise<Item[]> {
const fetchedAt = new Date().toISOString();
try {
const r = await fetch(url, {
cache: "no-store",
signal: AbortSignal.timeout(10000),
headers: {
"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36",
Accept: "application/rss+xml, application/xml, text/xml, */*",
},
});
if (!r.ok) return [];
const xml = await r.text();
if (!xml.includes("<rss") &&!xml.includes("<feed")) return [];
return parseRss(xml, source, fetchedAt);
} catch {
return [];
}
}

// ---------- NewsAPI（全球头条聚合，免费 Developer 计划每天 100 次） ----------
// 额度控制：服务端内存缓存 60 分钟（NEWSAPI_TTL_MS）——CDN 120 秒缓存下
// 本接口每 120 秒最多打一次源站，但 NewsAPI 只在缓存过期时才调，
// 每实例每天最多 24 次；多实例也远低于 100 次上限。
// 429（额度耗尽）后 6 小时内不再调用，自动降级到 RSS + 新浪/东财。
const NEWSAPI_TTL_MS = 60 * 60 * 1000;
const NEWSAPI_BLOCK_MS = 6 * 60 * 60 * 1000;
let newsApiCache: { items: Item[]; at: number} | null = null;
let newsApiBlockedUntil = 0;

async function fetchNewsApi(): Promise<Item[]> {
const key = process.env.NEWS_API_KEY;
if (!key) return [];
const now = Date.now();
if (now < newsApiBlockedUntil) return newsApiCache?.items?? [];
if (newsApiCache && now - newsApiCache.at < NEWSAPI_TTL_MS) return newsApiCache.items;
const fetchedAt = new Date().toISOString();
try {
const r = await fetch(
`https://newsapi.org/v2/top-headlines?category=business&language=en&pageSize=30&apiKey=${encodeURIComponent(key)}`,
{ cache: "no-store", signal: AbortSignal.timeout(10000), headers: { "User-Agent": "WHC/1.0"}},
);
if (r.status === 429) {
// 额度耗尽：6 小时内不再调 NewsAPI，用旧缓存降级。
newsApiBlockedUntil = now + NEWSAPI_BLOCK_MS;
return newsApiCache?.items?? [];
}
if (!r.ok) return newsApiCache?.items?? [];
const d = await r.json();
const arr = d?.articles;
if (!Array.isArray(arr)) return newsApiCache?.items?? [];
const items: Item[] = [];
for (const a of arr as { title?: string; url?: string; publishedAt?: string; source?: { name?: string}}[]) {
if (!a?.title ||!a?.url ||!a?.publishedAt) continue;
if (a.title === "[Removed]") continue; // NewsAPI 下架文章标记
const ts = Date.parse(a.publishedAt);
if (!Number.isFinite(ts) || ts <= 0) continue;
items.push({
title: a.title,
url: a.url,
time: new Date(ts).toISOString(),
fetchedAt,
source: a.source?.name?.trim() || "NewsAPI",
category: classify(a.title),
});
}
newsApiCache = { items, at: now};
return items;
} catch {
return newsApiCache?.items?? [];
}
}

export async function GET() {
// 性能：新闻几分钟才更新一次，120 秒缓存；每个源各 6 秒封顶——
// 慢的那个超时就跳过、不等它。任一源失败只影响该源，不整体 502。
const withTimeout = <T,>(p: Promise<T>, ms: number, fallback: T): Promise<T> =>
Promise.race([p, new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms))]);
const results = await Promise.all([
withTimeout(fetchSina(), 6000, [] as Item[]),
withTimeout(fetchEastmoney(), 6000, [] as Item[]),
withTimeout(fetchRss("https://www.cnbc.com/id/10000664/device/rss/rss.html", "CNBC"), 6000, [] as Item[]),
withTimeout(fetchRss("https://feeds.bbci.co.uk/news/business/rss.xml", "BBC"), 6000, [] as Item[]),
withTimeout(fetchRss("https://feeds.content.dowjones.io/public/rss/mw_topstories", "MarketWatch"), 6000, [] as Item[]),
withTimeout(fetchNewsApi(), 8000, [] as Item[]),
]);
const sourceNames = ["新浪财经", "东方财富", "CNBC", "BBC", "MarketWatch", "NewsAPI"];
const perSource: Item[][] = results;

// 新鲜度：只保留 48 小时内；发布时间比现在超前 1 小时以上视为异常，丢弃。
// （实测 2026-12-03：新浪滚动接口返回的全是 2024–2025 年旧闻，最新一条
// 是 2025-10-18，全部被新鲜度窗口过滤——该源当前无新鲜内容，靠东财兜底。）
const now = Date.now();
const isFresh = (x: Item) => {
const ts = Date.parse(x.time);
if (!Number.isFinite(ts)) return false;
return ts >= now - FRESH_MS && ts <= now + FUTURE_SKEW_MS;
};
const freshPerSource = perSource.map((arr) => arr.filter(isFresh));
const fresh = freshPerSource.flat();
// 降级：本轮没有贡献任何 48 小时内新闻的源（超时、返回空、全部过期都算），
// 页面如实展示。NewsAPI 无 Key 时本来就不拉，不算降级。
const degraded = sourceNames.filter((s, i) => {
if (freshPerSource[i].length > 0) return false;
if (s === "NewsAPI") return Boolean(process.env.NEWS_API_KEY);
return true;
});

// 去重（"最早发布优先"）：先按发布时间升序，同一标题只保留最早那条，
// 再按时间倒序展示。标题归一化去空白与标点；URL 相同也算重复。
const seenTitle = new Set<string>();
const seenUrl = new Set<string>();
const items = fresh
.sort((a, b) => new Date(a.time).getTime() - new Date(b.time).getTime())
.filter((x) => {
const k = normTitle(x.title);
if (seenTitle.has(k) || seenUrl.has(x.url)) return false;
seenTitle.add(k);
seenUrl.add(x.url);
return true;
})
.sort((x, y) => new Date(y.time).getTime() - new Date(x.time).getTime())
.slice(0, 100);

const sources = [...new Set(items.map((x) => x.source))];
const sourceCounts: Record<string, number> = {};
for (const x of items) sourceCounts[x.source] = (sourceCounts[x.source]?? 0) + 1;

if (items.length === 0) {
return NextResponse.json(
{
asOf: new Date().toISOString(),
items: [],
sources: [],
freshnessHours: FRESH_HOURS,
sourceCounts: {},
degraded,
error: "新闻源暂不可达",
},
{ status: 502},
);
}
return NextResponse.json(
{ asOf: new Date().toISOString(), items, sources, freshnessHours: FRESH_HOURS, sourceCounts, degraded},
// 性能：新闻 120 秒缓存，重复访问命中 CDN（~0.1s）。
{ headers: { "Cache-Control": "public, s-maxage=120, stale-while-revalidate=120"}},
);
}
