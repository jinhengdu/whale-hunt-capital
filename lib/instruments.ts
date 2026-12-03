// 品种解析：详情页 URL slug → 品种（市场、数据源、展示名）。
// slug 规则：
//   全球品种：gold / silver / dxy / sp500 / nasdaq / dow（Yahoo 期货/指数）
//   Crypto：以 USDT 结尾的交易对，如 BTCUSDT（Binance K 线）
//   A 股：sh/sz + 6 位代码，如 sh600519（Yahoo .SS/.SZ）
//   美股：1–5 位大写字母代码，如 NVDA（Yahoo）

export type InstrumentKind = "global" | "crypto" | "usstocks" | "ashares";

export type Instrument = {
  slug: string;
  kind: InstrumentKind;
  /** 自选接口用的 symbol（大写、符合 /^[A-Z0-9._-]{1,20}$/） */
  symbol: string;
  /** 默认展示名（中文）；详情页会用行情接口返回的真名覆盖 */
  name: string;
  /** 英文展示名（仅全球品种；详情页/市场卡片在英文模式下用它） */
  nameEn?: string;
  /** Yahoo chart 代码（非 crypto） */
  yahoo?: string;
  /** Binance 交易对（仅 crypto） */
  binance?: string;
  /** 价格货币符号 */
  currency: "$" | "¥";
};

const GLOBAL: Record<string, { yahoo: string; name: string; nameEn: string }> = {
  gold: { yahoo: "GC=F", name: "黄金", nameEn: "Gold" },
  silver: { yahoo: "SI=F", name: "白银", nameEn: "Silver" },
  dxy: { yahoo: "DX-Y.NYB", name: "美元指数", nameEn: "U.S. Dollar Index" },
  sp500: { yahoo: "^GSPC", name: "标普 500", nameEn: "S&P 500" },
  nasdaq: { yahoo: "^IXIC", name: "纳斯达克", nameEn: "Nasdaq" },
  dow: { yahoo: "^DJI", name: "道琼斯", nameEn: "Dow Jones" },
};

export function resolveInstrument(raw: string): Instrument | null {
  const slug = raw.trim();
  if (!slug) return null;
  const lower = slug.toLowerCase();
  const g = GLOBAL[lower];
  if (g) {
    return {
      slug: lower,
      kind: "global",
      symbol: lower.toUpperCase(),
      name: g.name,
      nameEn: g.nameEn,
      yahoo: g.yahoo,
      currency: "$",
    };
  }
  const upper = slug.toUpperCase();
  if (upper.length > 4 && upper.endsWith("USDT") && /^[A-Z0-9]+$/.test(upper)) {
    const base = upper.slice(0, -4);
    return {
      slug: upper,
      kind: "crypto",
      symbol: upper,
      name: `${base} / USDT`,
      binance: upper,
      currency: "$",
    };
  }
  const a = lower.match(/^(sh|sz)(\d{6})$/);
  if (a) {
    return {
      slug: lower,
      kind: "ashares",
      symbol: lower.toUpperCase(),
      name: lower,
      yahoo: `${a[2]}.${a[1] === "sh" ? "SS" : "SZ"}`,
      currency: "¥",
    };
  }
  if (/^[A-Z]{1,5}$/.test(upper)) {
    return {
      slug: upper,
      kind: "usstocks",
      symbol: upper,
      name: upper,
      yahoo: upper,
      currency: "$",
    };
  }
  return null;
}
