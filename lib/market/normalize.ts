// 统一行情数据结构（P0-3）与数据状态（P0-2）。
// 所有行情接口（overview / crypto / usstocks / ashares / market / history / fred）
// 共用这一套：字段名、单位、精度、来源、时间、状态口径一致。
// 前端按 status 展示：LIVE 正常显示；DELAYED 显示延迟标识；STALE 醒目标记过期；
// ERROR 不显示伪造数值，只显示错误状态。

export type MarketStatus = "LIVE" | "DELAYED" | "STALE" | "ERROR";

// 统一行情（P0-3，报告 2.4 节）：
// symbol 品种代码；price 现价（数值，禁止字符串数字）；change24h 涨跌幅 %
// （如 +3.00 表示 +3%；日频品种为当日相对昨收的涨跌幅）；currency 计价币种；
// source 数据来源；marketTime 行情所属时间（交易所最后一笔成交 / 收盘时间）；
// fetchedAt 本系统获取时间；status 数据状态。
export interface MarketQuote {
  symbol: string;
  price: number | null;
  change24h: number | null;
  currency: string;
  source: string;
  marketTime: string | null;
  fetchedAt: string;
  status: MarketStatus;
}

// ---------- 状态阈值（写清楚，不混用） ----------
// 各数据源的“实时”口径不同，阈值按数据源定：
// - Binance（crypto / market）：实时推送，LIVE ≤ 2 分钟，DELAYED ≤ 15 分钟，STALE > 15 分钟。
// - 延迟源（Yahoo / TradingView / 新浪免费公开报价）：本身约 10–15 分钟延迟，
//   LIVE ≤ 20 分钟，DELAYED ≤ 60 分钟，STALE > 60 分钟。
// - 会话收盘价（市场休市）：报价为上一交易日收盘，marketTime 为收盘时间；
//   收盘价在 48 小时内属“最新可用”，标 DELAYED；超过 48 小时标 STALE。
// - FRED 官方数据：按频率给窗口（日频 3 天、月频 45 天、季频 120 天）；
//   在窗口内 LIVE，2 倍窗口内 DELAYED，超过 2 倍窗口 STALE。
export const LIVE_BINANCE_MS = 2 * 60 * 1000;
export const DELAYED_BINANCE_MS = 15 * 60 * 1000;
export const LIVE_DELAYED_SOURCE_MS = 20 * 60 * 1000;
export const DELAYED_DELAYED_SOURCE_MS = 60 * 60 * 1000;
export const CLOSE_FRESH_MS = 48 * 60 * 60 * 1000;

export type QuoteProfile = "binance" | "delayed" | "fred";

// FRED 各系列的预期更新窗口（按频率）：日频 3 天、月频 45 天、季频 120 天。
export const FRED_WINDOW_MS: Record<string, number> = {
  daily: 3 * 24 * 60 * 60 * 1000,
  monthly: 45 * 24 * 60 * 60 * 1000,
  quarterly: 120 * 24 * 60 * 60 * 1000,
};

export function quoteStatus(
  marketTime: string | null | undefined,
  fetchedAt: Date,
  profile: QuoteProfile,
  opts?: { isClose?: boolean; fredWindowMs?: number },
): MarketStatus {
  if (!marketTime) return "ERROR";
  const mt = Date.parse(marketTime);
  if (!Number.isFinite(mt)) return "ERROR";
  const age = fetchedAt.getTime() - mt;
  if (age < 0) return "LIVE"; // 时钟偏差 / 行情时间略超前，按实时处理
  if (opts?.isClose) {
    // 会话收盘价：休市时最新可用，48 小时内 DELAYED，超过 STALE。
    return age <= CLOSE_FRESH_MS ? "DELAYED" : "STALE";
  }
  if (profile === "fred") {
    const win = opts?.fredWindowMs ?? FRED_WINDOW_MS.daily;
    if (age <= win) return "LIVE";
    if (age <= win * 2) return "DELAYED";
    return "STALE";
  }
  if (profile === "binance") {
    if (age <= LIVE_BINANCE_MS) return "LIVE";
    if (age <= DELAYED_BINANCE_MS) return "DELAYED";
    return "STALE";
  }
  // delayed source（Yahoo / TradingView / 新浪）
  if (age <= LIVE_DELAYED_SOURCE_MS) return "LIVE";
  if (age <= DELAYED_DELAYED_SOURCE_MS) return "DELAYED";
  return "STALE";
}

// ---------- 精度（P0-3） ----------
// 价格保留合理小数位，禁止 Yahoo 原始全精度 float（如 44.23699951171875）
// 与字符串数字（如 "58736.00000000"）：≥ 1 保留 2 位，< 1 保留 4 位。
export function roundPrice(p: number): number {
  if (!Number.isFinite(p)) return NaN;
  const digits = Math.abs(p) >= 1 ? 2 : 4;
  return Number(p.toFixed(digits));
}

export function roundPct(p: number): number {
  if (!Number.isFinite(p)) return NaN;
  return Number(p.toFixed(2));
}

// ---------- 市场开盘判断（区分“盘中实时价”与“收盘价”） ----------
// 只做日历级判断（工作日 + 时段），节假日不单独处理：节假日时 marketTime 会落在
// 前一交易日，isClose 的“marketTime 非当日”分支仍会把它判为收盘价，不会误标 STALE。

type TzParts = { weekday: string; hour: number; minute: number; date: string };

function tzParts(now: Date, timeZone: string): TzParts {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    hour: "numeric",
    minute: "numeric",
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return {
    weekday: get("weekday"),
    hour: Number(get("hour")) || 0,
    minute: Number(get("minute")) || 0,
    date: `${get("year")}-${get("month")}-${get("day")}`,
  };
}

// 美股：周一至周五 9:30–16:00（美东时间）。
export function isUsMarketOpen(now: Date): boolean {
  const p = tzParts(now, "America/New_York");
  if (p.weekday === "Sat" || p.weekday === "Sun") return false;
  const mins = p.hour * 60 + p.minute;
  return mins >= 9 * 60 + 30 && mins < 16 * 60;
}

// A 股：周一至周五 9:30–11:30、13:00–15:00（北京时间）。
export function isCnMarketOpen(now: Date): boolean {
  const p = tzParts(now, "Asia/Shanghai");
  if (p.weekday === "Sat" || p.weekday === "Sun") return false;
  const mins = p.hour * 60 + p.minute;
  return (mins >= 9 * 60 + 30 && mins < 11 * 60 + 30) || (mins >= 13 * 60 && mins < 15 * 60);
}

// 日线日期是否为收盘价：barDate 是交易日历日期（YYYY-MM-DD），与市场当地今日比较。
// 注意不能把 barDate 转成午夜 UTC 再比——午夜 UTC 在美东是前一日傍晚，会把当日误判为收盘。
export function isBarDateClose(barDate: string, now: Date, market: "us" | "cn" | "comex"): boolean {
  const tz = market === "cn" ? "Asia/Shanghai" : "America/New_York";
  const today = tzParts(now, tz).date;
  if (barDate < today) return true;
  if (market === "us") return !isUsMarketOpen(now);
  if (market === "cn") return !isCnMarketOpen(now);
  return false; // comex：当日即视为盘中
}

// 某报价是否为“会话收盘价”（而非盘中实时价）：
// market 为 "us" | "cn" 时看当时是否开盘；"comex"（金银/DXY 近 24 小时交易）只看日期。
// 任一分支成立即判为收盘价：休市中，或 marketTime 已不是当日。
export function isCloseQuote(
  marketTime: string | null | undefined,
  now: Date,
  market: "us" | "cn" | "comex",
): boolean {
  if (!marketTime) return false;
  const tz = market === "cn" ? "Asia/Shanghai" : "America/New_York";
  const mtDate = tzParts(new Date(marketTime), tz).date;
  const nowDate = tzParts(now, tz).date;
  if (mtDate < nowDate) return true;
  if (market === "us") return !isUsMarketOpen(now);
  if (market === "cn") return !isCnMarketOpen(now);
  return false; // comex：当日即视为盘中
}

// ---- 美股收盘时间（TradingView 不返回时间戳，休市时用上一收盘时间作 marketTime） ----
// 美东时区相对 UTC 的偏移（毫秒），自动处理夏令时。
function etOffsetMs(at: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(at);
  const get = (t: string) => parts.find((x) => x.type === t)?.value ?? "";
  const wallAsUTC = Date.UTC(
    Number(get("year")),
    Number(get("month")) - 1,
    Number(get("day")),
    Number(get("hour")) % 24,
    Number(get("minute")),
    Number(get("second")),
  );
  return wallAsUTC - at.getTime();
}

// 最近一次美股收盘时间（16:00 美东）的 ISO 字符串；盘中返回 null（用 fetchedAt 即可）。
// 节假日不单独处理：节假日当天按“已过 16:00 的工作日”会算到当天 16:00，
// 但实际 marketTime 仍以前一交易日收盘为准的偏差只有 1 天内，状态仍为 DELAYED，不误标 STALE。
export function lastUsCloseISO(now: Date): string | null {
  if (isUsMarketOpen(now)) return null;
  const p = tzParts(now, "America/New_York");
  let cy = Number(p.date.slice(0, 4));
  let cm = Number(p.date.slice(5, 7));
  let cd = Number(p.date.slice(8, 10));
  const mins = p.hour * 60 + p.minute;
  const isWeekday = (yy: number, mm: number, dd: number) => {
    const wd = new Date(Date.UTC(yy, mm - 1, dd)).getUTCDay();
    return wd !== 0 && wd !== 6;
  };
  // 收盘日：当日工作日且已过 16:00 → 当日；否则往前推到最近的工作日。
  if (!(isWeekday(cy, cm, cd) && mins >= 16 * 60)) {
    do {
      const t = Date.UTC(cy, cm - 1, cd) - 24 * 60 * 60 * 1000;
      const dt = new Date(t);
      cy = dt.getUTCFullYear();
      cm = dt.getUTCMonth() + 1;
      cd = dt.getUTCDate();
    } while (!isWeekday(cy, cm, cd));
  }
  const wallAsUTC = Date.UTC(cy, cm - 1, cd, 16, 0, 0);
  // 两次迭代求偏移，处理夏令时切换边界。
  let offset = etOffsetMs(new Date(wallAsUTC));
  let closeUTC = wallAsUTC - offset;
  offset = etOffsetMs(new Date(closeUTC));
  closeUTC = wallAsUTC - offset;
  return new Date(closeUTC).toISOString();
}

// 汇总状态：取最差（ERROR > STALE > DELAYED > LIVE），用于表格级状态行。
export function worstStatus(statuses: MarketStatus[]): MarketStatus {
  if (statuses.includes("ERROR")) return "ERROR";
  if (statuses.includes("STALE")) return "STALE";
  if (statuses.includes("DELAYED")) return "DELAYED";
  return "LIVE";
}
