import { NextResponse } from "next/server";
import { resolveInstrument } from "@/lib/instruments";
import {
  CLOSE_FRESH_MS,
  isBarDateClose,
  isCloseQuote,
  quoteStatus,
  roundPct,
  roundPrice,
  worstStatus,
  type MarketQuote,
  type MarketStatus,
} from "@/lib/market/normalize";

export const revalidate = 0;

// A 股行情：多源自动切换（2026-12-03 新浪持续 502 后接入备用链）。
// 优先级：雅虎（主）→ 腾讯（备用）→ 新浪（最后备用）。每次请求按顺序尝试，
// 先成功者胜；雅虎恢复后自动回到雅虎。单源超时 5 秒，三次串行最坏约 15 秒，
// 不拖垮响应（Vercel 函数与保活 20 秒超时内）。
//   雅虎：chart v8（与 /api/history、/api/overview 同源，已验证 Vercel 可达），
//     range=1mo 取最后两根日线算现价/昨收（与详情页口径一致）；marketTime 取
//     meta.regularMarketTime，缺失时置 null、状态按日线日期判（绝不用合成时间冒充）。
//     雅虎不提供成交额，amount 置 null（前端显示 —）；成交量为股数，÷100 换算成手，
//     与新浪/腾讯口径一致。雅虎 A 股约 15 分钟延迟，文案如实标注。
//   腾讯：qt.gtimg.cn（GBK 文本，v_代码="..."，~ 分隔；字段：[3]现价 [4]昨收
//     [5]今开 [30]行情时间（紧凑 14 位 YYYYMMDDHHMMSS）[33]最高 [34]最低
//     [36]成交量（手）[37]成交额（万元）；成交额 ×10000 换算成元）。
//   新浪：hq.sinajs.cn（原单源逻辑，超时由 10 秒改为 5 秒）。
// 指数 + 20 只蓝筹样本池；涨幅榜/跌幅榜/成交额榜基于该样本池计算（页面上如实注明）。
// ?source=yahoo|tencent|sina 可强制指定源（上线验证与排障用；默认自动切换）。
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

type SourceKey = "yahoo" | "tencent" | "sina";

const SOURCE_LABEL: Record<SourceKey, string> = {
  yahoo: "Yahoo Finance",
  tencent: "腾讯行情",
  sina: "新浪财经",
};

const SOURCE_RESPONSE_LABEL: Record<SourceKey, string> = {
  yahoo: "Yahoo Finance 公开报价",
  tencent: "腾讯行情公开报价",
  sina: "新浪财经公开行情",
};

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
  amount: number | null;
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

// 北京时间 HH:MM:SS（行情时间字段用）。
function bjTime(iso: string): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "";
  return d.toLocaleTimeString("en-GB", { timeZone: "Asia/Shanghai", hour12: false });
}

// 雅虎日线日期判状态（marketTime 缺失时沿用 /api/history 的做法）：
// 收盘价 48 小时内 DELAYED、超了 STALE；当日盘中价 LIVE。
function statusByBarDate(barDate: string, fetchedAt: Date): MarketStatus {
  const isClose = isBarDateClose(barDate, fetchedAt, "cn");
  if (!isClose) return "LIVE";
  const barAgeMs = fetchedAt.getTime() - Date.parse(`${barDate}T00:00:00Z`);
  return barAgeMs <= CLOSE_FRESH_MS ? "DELAYED" : "STALE";
}

function buildQuote(
  code: string,
  name: string,
  price: number,
  prevClose: number,
  open: number,
  high: number,
  low: number,
  volume: number,
  amount: number | null,
  date: string,
  time: string,
  marketTime: string | null,
  fetchedAt: Date,
  sourceKey: SourceKey,
  barDateForStatus?: string,
): Quote | null {
  const p = roundPrice(price);
  const pc = roundPrice(prevClose);
  if (!p || !pc) return null;
  const changePercent = roundPct(((p - pc) / pc) * 100);
  const isClose = isCloseQuote(marketTime, fetchedAt, "cn");
  const status: MarketStatus = marketTime
    ? quoteStatus(marketTime, fetchedAt, "delayed", { isClose })
    : barDateForStatus
      ? statusByBarDate(barDateForStatus, fetchedAt)
      : "ERROR";
  return {
    code,
    name,
    symbol: code.toUpperCase(),
    price: p,
    prevClose: pc,
    change: roundPrice(p - pc),
    changePercent,
    change24h: changePercent,
    currency: "CNY",
    source: SOURCE_LABEL[sourceKey],
    marketTime,
    fetchedAt: fetchedAt.toISOString(),
    status,
    open: roundPrice(open),
    high: roundPrice(high),
    low: roundPrice(low),
    volume: Math.round(volume),
    amount: amount === null ? null : Math.round(amount),
    date,
    time,
  };
}

// ---------- 雅虎（主） ----------
// chart v8 range=1mo：最后两根日线算现价/昨收；marketTime 取 regularMarketTime。
// 24 个品种并行拉取，单请求 5 秒超时；部分失败不影响其余品种（与新浪原逻辑一致，
// 指数与个股都为空才算本源失败）。
async function fetchYahooQuotes(fetchedAt: Date): Promise<Map<string, Quote> | null> {
  const all = [...INDICES, ...POOL];
  const jobs = all.map(async (x) => {
    const inst = resolveInstrument(x.code);
    if (!inst?.yahoo) return null;
    try {
      const r = await fetch(
        `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(inst.yahoo)}?range=1mo&interval=1d`,
        { cache: "no-store", signal: AbortSignal.timeout(5000), headers: { "User-Agent": "Mozilla/5.0" } },
      );
      if (!r.ok) return null;
      const d = await r.json();
      const result = d?.chart?.result?.[0];
      if (!result) return null;
      const timestamps: number[] = Array.isArray(result.timestamp) ? result.timestamp : [];
      const q = result?.indicators?.quote?.[0] ?? {};
      const closes: (number | null)[] = Array.isArray(q.close) ? q.close : [];
      const opens: (number | null)[] = Array.isArray(q.open) ? q.open : [];
      const highs: (number | null)[] = Array.isArray(q.high) ? q.high : [];
      const lows: (number | null)[] = Array.isArray(q.low) ? q.low : [];
      const volumes: (number | null)[] = Array.isArray(q.volume) ? q.volume : [];
      const bars: { date: string; open: number; high: number; low: number; close: number; volume: number }[] = [];
      for (let i = 0; i < timestamps.length; i++) {
        const close = closes[i];
        if (typeof close !== "number" || !Number.isFinite(close)) continue;
        const o = opens[i];
        const h = highs[i];
        const l = lows[i];
        const v = volumes[i];
        bars.push({
          date: new Date(timestamps[i] * 1000).toISOString().slice(0, 10),
          open: typeof o === "number" ? o : close,
          high: typeof h === "number" ? h : close,
          low: typeof l === "number" ? l : close,
          close,
          volume: typeof v === "number" ? v : 0,
        });
      }
      if (bars.length === 0) return null;
      const last = bars[bars.length - 1];
      // 昨日收盘必须取自上一根真实日线：雅虎对 399006.SZ（创业板指）、
      // 000300.SS（沪深300）只返回 1 根日线（即使 range=3mo），此时没有上一根
      // 日线——绝不能拿当日开盘价冒充昨收（会把 -0.8% 算成 0%）。只有 1 根日线
      // 的品种本条返回 null，由调用方用腾讯补全；腾讯也拿不到时该品种缺省展示。
      if (bars.length < 2) return null;
      const prevBar = bars[bars.length - 2];
      const meta = result?.meta ?? {};
      const rmt =
        typeof meta.regularMarketTime === "number" && meta.regularMarketTime > 0
          ? meta.regularMarketTime * 1000
          : null;
      const marketTime = rmt ? new Date(rmt).toISOString() : null;
      // 成交量：雅虎为股数，÷100 换算成手（与新浪/腾讯口径一致）；指数无成交量概念，0 即 0。
      // 成交额：雅虎日线不提供，置 null（前端显示 —），绝不用收盘价×成交量估算冒充。
      return buildQuote(
        x.code,
        x.name,
        last.close,
        prevBar.close,
        last.open,
        last.high,
        last.low,
        last.volume / 100,
        null,
        last.date,
        marketTime ? bjTime(marketTime) : "",
        marketTime,
        fetchedAt,
        "yahoo",
        last.date,
      );
    } catch {
      return null;
    }
  });
  const rows = (await Promise.all(jobs)).filter((x): x is Quote => !!x);
  if (rows.length === 0) return null;
  const map = new Map<string, Quote>();
  for (const q of rows) map.set(q.code, q);
  return map;
}

// ---------- 腾讯（备用） ----------
// qt.gtimg.cn 单请求批量拉取（GBK 文本，v_代码="..."，~ 分隔）。
// 字段：[3]现价 [4]昨收 [5]今开 [30]行情时间 [33]最高 [34]最低 [36]成交量（手）
// [37]成交额（万元，×10000 换算成元）。时间 [30] 为紧凑 14 位 YYYYMMDDHHMMSS，
// 防御性兼容 "YYYY-MM-DD HH:MM:SS" 与 "HH:MM:SS"（后者按当日北京时间算）。
function parseTencentTime(raw: string, fetchedAt: Date): string | null {
  const s = (raw ?? "").trim();
  if (!s) return null;
  let m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/.exec(s);
  if (m) {
    const t = Date.parse(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}+08:00`);
    return Number.isFinite(t) ? new Date(t).toISOString() : null;
  }
  m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})$/.exec(s);
  if (m) {
    const t = Date.parse(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}+08:00`);
    return Number.isFinite(t) ? new Date(t).toISOString() : null;
  }
  m = /^(\d{2}):(\d{2}):(\d{2})$/.exec(s);
  if (m) {
    const bj = new Date(fetchedAt.getTime() + 8 * 60 * 60 * 1000);
    const date = bj.toISOString().slice(0, 10);
    const t = Date.parse(`${date}T${m[1]}:${m[2]}:${m[3]}+08:00`);
    return Number.isFinite(t) ? new Date(t).toISOString() : null;
  }
  return null;
}

async function fetchTencentQuotes(fetchedAt: Date): Promise<Map<string, Quote> | null> {
  try {
    const codes = [...INDICES, ...POOL].map((x) => x.code);
    const r = await fetch(`https://qt.gtimg.cn/q=${codes.join(",")}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
      headers: { "User-Agent": "Mozilla/5.0" },
    });
    if (!r.ok) return null;
    const text = decodeGb(await r.arrayBuffer());
    const map = new Map<string, Quote>();
    const re = /v_(\w+)="([^"]*)"/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      const code = m[1];
      const f = m[2].split("~");
      if (f.length < 38) continue;
      const item = [...INDICES, ...POOL].find((x) => x.code === code);
      if (!item) continue;
      const marketTime = parseTencentTime(f[30] ?? "", fetchedAt);
      // marketTime 是行情所属时间的唯一依据，解析不出不冒充：该条跳过。
      if (!marketTime) continue;
      const date = marketTime.slice(0, 10);
      const amountRaw = Number(f[37]);
      const q = buildQuote(
        code,
        item.name,
        Number(f[3]),
        Number(f[4]),
        Number(f[5]),
        Number(f[33]),
        Number(f[34]),
        Number(f[36]) || 0,
        Number.isFinite(amountRaw) && amountRaw > 0 ? amountRaw * 10000 : null,
        date,
        bjTime(marketTime),
        marketTime,
        fetchedAt,
        "tencent",
      );
      if (q) map.set(code, q);
    }
    return map.size > 0 ? map : null;
  } catch {
    return null;
  }
}

// ---------- 新浪（最后备用，原单源逻辑，超时 10 秒→5 秒） ----------
async function fetchSinaQuotes(fetchedAt: Date): Promise<Map<string, Quote> | null> {
  try {
    const codes = [...INDICES, ...POOL].map((x) => x.code);
    const r = await fetch(`https://hq.sinajs.cn/list=${codes.join(",")}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
      headers: {
        Referer: "http://finance.sina.com.cn",
        "User-Agent": "Mozilla/5.0",
      },
    });
    if (!r.ok) return null;
    const text = decodeGb(await r.arrayBuffer());
    const map = new Map<string, Quote>();
    const re = /var hq_str_(\w+)="([^"]*)"/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      const code = m[1];
      const f = m[2].split(",");
      if (f.length < 10) continue;
      const item = [...INDICES, ...POOL].find((x) => x.code === code);
      const name = item?.name ?? f[0] ?? code;
      const prevClose = roundPrice(Number(f[2]) || 0);
      const price = roundPrice(Number(f[3]) || 0);
      if (!prevClose || !price) continue;
      // marketTime：新浪自带行情日期/时间（北京时间），直接取用，不用获取时间冒充。
      const date = f[30] ?? "";
      const time = f[31] ?? "";
      let marketTime: string | null = null;
      if (/^\d{4}-\d{2}-\d{2}$/.test(date) && /^\d{2}:\d{2}:\d{2}$/.test(time)) {
        const t = Date.parse(`${date}T${time}+08:00`);
        if (Number.isFinite(t)) marketTime = new Date(t).toISOString();
      }
      if (!marketTime) continue;
      const q = buildQuote(
        code,
        name,
        price,
        prevClose,
        Number(f[1]) || 0,
        Number(f[4]) || 0,
        Number(f[5]) || 0,
        Number(f[8]) || 0,
        Number(f[9]) || 0,
        date,
        time,
        marketTime,
        fetchedAt,
        "sina",
      );
      if (q) map.set(code, q);
    }
    return map.size > 0 ? map : null;
  } catch {
    return null;
  }
}

const FETCHERS: Record<SourceKey, (fetchedAt: Date) => Promise<Map<string, Quote> | null>> = {
  yahoo: fetchYahooQuotes,
  tencent: fetchTencentQuotes,
  sina: fetchSinaQuotes,
};

export async function GET(req: Request) {
  const fetchedAt = new Date();
  try {
    const forced = new URL(req.url).searchParams.get("source");
    const chain: SourceKey[] =
      forced === "yahoo" || forced === "tencent" || forced === "sina"
        ? [forced]
        : ["yahoo", "tencent", "sina"];
    let map: Map<string, Quote> | null = null;
    let used: SourceKey | null = null;
    for (const key of chain) {
      map = await FETCHERS[key](fetchedAt);
      if (map && map.size > 0) {
        used = key;
        break;
      }
    }
    if (!map || !used || map.size === 0) throw new Error("all sources failed");
    // 雅虎主源补全：雅虎对个别指数（创业板指、沪深300）只返回 1 根日线、算不出
    // 昨收时，该品种用腾讯单条补全（逐条 source 字段如实标注）；腾讯也拿不到时
    // 该品种缺省展示，绝不拿开盘价冒充昨收。补全只发生在雅虎主源时。
    let completedNames: string[] = [];
    if (used === "yahoo") {
      const missing = [...INDICES, ...POOL].filter((x) => !map!.has(x.code));
      if (missing.length > 0) {
        const tx = await fetchTencentQuotes(fetchedAt);
        if (tx) {
          for (const m of missing) {
            const q = tx.get(m.code);
            if (q) {
              map.set(m.code, q);
              completedNames.push(m.name);
            }
          }
        }
      }
    }
    const indices = INDICES.map((x) => map.get(x.code)).filter((x): x is Quote => !!x);
    const stocks = POOL.map((x) => map.get(x.code)).filter((x): x is Quote => !!x);
    if (indices.length === 0 && stocks.length === 0) {
      throw new Error("empty");
    }
    const byChange = [...stocks].sort((a, b) => b.changePercent - a.changePercent);
    // 成交额榜：按成交额排；若本源不提供成交额（雅虎 amount 为 null），
    // 退回按成交量排（榜单只展示名称与涨跌幅，数值本身真实；口径见代码注释）。
    const hasAmount = stocks.some((x) => x.amount !== null && x.amount > 0);
    const byAmount = [...stocks].sort((a, b) =>
      hasAmount ? (b.amount ?? -1) - (a.amount ?? -1) : b.volume - a.volume,
    );
    const all = [...indices, ...stocks];
    // 性能：行情 30 秒缓存，重复访问命中 CDN（~0.1s），上游只在缓存过期时才拉。
    return NextResponse.json(
      {
        asOf: fetchedAt.toISOString(),
        fetchedAt: fetchedAt.toISOString(),
        source:
          completedNames.length > 0
            ? `${SOURCE_RESPONSE_LABEL[used]}（${completedNames.join("、")}由腾讯行情提供）`
            : SOURCE_RESPONSE_LABEL[used],
        sourceKey: used,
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
