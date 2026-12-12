"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useLanguage, type DictKey } from "@/lib/i18n";
import { resolveInstrument } from "@/lib/instruments";
import { fmtMarketTime, StatusTag } from "@/components/market-status";
import type { MarketStatus } from "@/lib/market/normalize";

// 市场板块共享组件：锚点卡片、美债、crypto 全市场、美股科技股、A 股、自选。
// 数据源与刷新频率见各组件注释；所有「快速轮询」类数据都如实标注延迟。

// ---------- 登录状态 / 自选 ----------

type Me = { id: string; username: string; email: string; role?: string } | null;

export function useMe() {
  const [me, setMe] = useState<Me>(null);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((d) => setMe(d?.user ?? null))
      .catch(() => setMe(null))
      .finally(() => setLoaded(true));
  }, []);
  return { me, loaded, isInternal: me?.role === "internal" };
}

export type WatchItem = { symbol: string; market: string };

export function useWatchlist() {
  const { t } = useLanguage();
  const tRef = useRef(t);
  tRef.current = t;
  const { me, loaded } = useMe();
  const [items, setItems] = useState<WatchItem[]>([]);
  const [notice, setNotice] = useState("");
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // 正在请求中的自选切换（按 market:symbol），防快速连点重复提交。
  const pendingRef = useRef<Set<string>>(new Set());
  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(""), 8000);
  }, []);
  useEffect(
    () => () => {
      if (noticeTimer.current) clearTimeout(noticeTimer.current);
    },
    [],
  );
  const refresh = useCallback(async () => {
    if (!me) {
      setItems([]);
      return;
    }
    try {
      const r = await fetch("/api/watchlist");
      const d = await r.json();
      if (r.ok && Array.isArray(d?.items)) setItems(d.items);
    } catch {
      /* 保持旧值 */
    }
  }, [me]);
  useEffect(() => {
    if (loaded) refresh();
  }, [loaded, refresh]);
  const has = useCallback(
    (symbol: string, market: string) => items.some((x) => x.symbol === symbol && x.market === market),
    [items],
  );
  const toggle = useCallback(
    async (symbol: string, market: string) => {
      if (!me) {
        // 未登录点星星不再静默失败：明确提示并引导去登录。
        showNotice(tRef.current("ms.watchLogin"));
        return "login";
      }
      // 防重复提交：同一标的正在请求时忽略重复点击。否则快速连点两次都会按
      // “未收藏”发 POST，第二次的 {ok:true, exists:true} 也会被当成新收藏，
      // 乐观更新追加出第二行，同一标的在自选里出现两次。
      const key = `${market}:${symbol}`;
      if (pendingRef.current.has(key)) return "pending";
      pendingRef.current.add(key);
      try {
        const starred = has(symbol, market);
        const r = await fetch("/api/watchlist", {
          method: starred ? "DELETE" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ symbol, market }),
        });
        if (r.ok) {
          setNotice("");
          setItems((prev) =>
            starred
              ? prev.filter((x) => !(x.symbol === symbol && x.market === market))
              : prev.some((x) => x.symbol === symbol && x.market === market)
                ? prev
                : [...prev, { symbol, market }],
          );
          return "ok";
        }
        showNotice(tRef.current("ms.watchFail"));
        return "error";
      } finally {
        pendingRef.current.delete(key);
      }
    },
    [me, has, showNotice],
  );
  return { me, loaded, items, has, toggle, refresh, notice };
}

// 自选提示：未登录时显示显眼的登录引导；点星星失败时显示错误提示。
// 放在每张行情表下方，替代原来只有一行小灰字的提示。
function WatchHint({ watch }: { watch: ReturnType<typeof useWatchlist> }) {
  const { t } = useLanguage();
  if (watch.notice) {
    return (
      <div className="notice" style={{ marginTop: 10 }}>
        {watch.notice}
        {/* 只有未登录时的提示才需要登录链接；已登录后失败是服务端问题，不应再提示去登录 */}
        {!watch.me ? (
          <a href="/auth" style={{ color: "#d6b46a" }}> {t("ms.watchLoginLink")}</a>
        ) : null}
      </div>
    );
  }
  if (!watch.me && watch.loaded) {
    return (
      <div className="notice" style={{ marginTop: 10 }}>
        {t("ms.watchHint")}
        <a href="/auth" style={{ color: "#d6b46a" }}> {t("ms.watchLoginLink")}</a>
      </div>
    );
  }
  return null;
}

function Star({ starred, onClick }: { starred: boolean; onClick: () => void }) {
  const { t } = useLanguage();
  return (
    <button
      type="button"
      onClick={onClick}
      title={starred ? t("ms.starRemove") : t("ms.starAdd")}
      style={{
        background: "none",
        border: "none",
        cursor: "pointer",
        color: starred ? "#d6b46a" : "#5c6b78",
        fontSize: 16,
        padding: "0 4px",
        lineHeight: 1,
      }}
    >
      {starred ? "★" : "☆"}
    </button>
  );
}

function fmt(n: number | null | undefined, digits = 2): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  // 极小价格（PEPE/SHIB 等）自动增加小数位，避免显示 $0.0000
  const d = n !== 0 && Math.abs(n) < 0.01 ? Math.min(10, Math.max(digits, Math.ceil(-Math.log10(Math.abs(n))) + 3)) : digits;
  return n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
}

function fmtBig(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  if (n >= 1e12) return `$${(n / 1e12).toFixed(2)}T`;
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
  return `$${fmt(n, 0)}`;
}

function Change({ v, suffix = "%" }: { v: number | null | undefined; suffix?: string }) {
  if (v === null || v === undefined || !Number.isFinite(v)) return <span>—</span>;
  return (
    <span className={v >= 0 ? "positive" : "negative"}>
      {v >= 0 ? "+" : ""}
      {fmt(v)}
      {suffix}
    </span>
  );
}

// 表格级状态行：整体状态（取最差）+ 获取时间。过期时整表数据都不可信，醒目提示。
function TableStatus({ status, fetchedAt }: { status?: MarketStatus; fetchedAt?: string }) {
  const { t, locale } = useLanguage();
  if (!status && !fetchedAt) return null;
  return (
    <span className="muted" style={{ fontSize: 12, display: "inline-flex", alignItems: "center", gap: 6 }}>
      {status ? <StatusTag status={status} /> : null}
      {fetchedAt
        ? `${t("ms.updatedAt")} ${new Date(fetchedAt).toLocaleString(locale === "zh" ? "zh-CN" : "en-US", { hour12: false })}`
        : ""}
      {status === "STALE" || status === "ERROR" ? (
        <span style={{ color: "#e5484d" }}>{t("market.staleNote")}</span>
      ) : null}
    </span>
  );
}

// ---------- 1. 贵金属与指数锚点卡片 ----------
// 数据源：Yahoo Finance 公开报价（GC=F、SI=F、DX-Y.NYB、^GSPC、^IXIC、^DJI）。
// 盘中报价，页面打开后每 60 秒刷新；快速轮询，可能延迟数秒至数分钟。

type OverviewItem = {
  id: string;
  symbol: string;
  name: string;
  price: number | null;
  change: number | null;
  changePercent: number | null;
  marketTime?: string | null;
  status?: MarketStatus;
};

export function OverviewCards() {
  const { t, locale } = useLanguage();
  const tRef = useRef(t);
  tRef.current = t;
  const [items, setItems] = useState<OverviewItem[]>([]);
  const [asOf, setAsOf] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const r = await fetch("/api/overview");
        const d = await r.json();
        if (!r.ok) throw new Error("overview");
        if (cancelled) return;
        setItems(Array.isArray(d?.items) ? d.items : []);
        setAsOf(d?.fetchedAt ?? d?.asOf ?? "");
        setError("");
      } catch {
        if (!cancelled) setError(tRef.current("ms.overviewError"));
      }
    }
    load();
    const t = setInterval(load, 60 * 1000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, []);
  const ratio = useMemo(() => {
    const gold = items.find((x) => x.symbol === "XAU/USD")?.price;
    const silver = items.find((x) => x.symbol === "XAG/USD")?.price;
    if (gold && silver) return gold / silver;
    return null;
  }, [items]);
  const anyStale = items.some((x) => x.status === "STALE" || x.status === "ERROR");
  if (error && items.length === 0) return <p className="loading">{error}</p>;
  return (
    <div>
      <div className="grid grid-3" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(150px,1fr))" }}>
        {items.map((x) => {
          // /api/overview 返回的名字是中文（黄金/白银/美元指数…）；英文模式用
          // instruments.ts 里的英文名（Gold / Silver / U.S. Dollar Index…）。
          const inst = resolveInstrument(x.id);
          const label = inst?.nameEn && locale === "en" ? inst.nameEn : x.name;
          return (
            <Link key={x.symbol} href={`/markets/${x.id}`} style={{ textDecoration: "none", color: "inherit" }}>
              <div className="card" style={{ cursor: "pointer", height: "100%" }}>
                <div className="metric-label" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                  <span>{label}</span>
                  {x.status ? <StatusTag status={x.status} /> : null}
                </div>
                <div className="metric-value" style={{ fontSize: 20 }}>
                  {x.price !== null ? fmt(x.price) : "—"}
                </div>
                <div className="market-change">
                  <Change v={x.changePercent} /> {x.change !== null ? `(${x.change >= 0 ? "+" : ""}${fmt(x.change)})` : ""}{" "}
                  <span className="muted" style={{ fontSize: 11 }}>· {t("market.changeToday")}</span>
                </div>
                <div className="muted" style={{ fontSize: 11, marginTop: 4 }}>
                  {t("market.marketTime")} {fmtMarketTime(x.marketTime, locale)}
                </div>
              </div>
            </Link>
          );
        })}
        <div className="card">
          <div className="metric-label">{t("ms.ratio")}</div>
          <div className="metric-value" style={{ fontSize: 20 }}>{ratio ? fmt(ratio) : "—"}</div>
          <div className="market-change muted">{t("ms.ratioDesc")}</div>
        </div>
      </div>
      {anyStale ? (
        <p style={{ fontSize: 12, marginTop: 10, color: "#e5484d" }}>{t("market.staleNote")}</p>
      ) : null}
      <p className="muted" style={{ fontSize: 11, marginTop: 10 }}>
        {t("ms.overviewNote")}
        {asOf ? ` · ${t("ms.updatedAt")} ${new Date(asOf).toLocaleString(locale === "zh" ? "zh-CN" : "en-US", { hour12: false })}` : ""}
      </p>
    </div>
  );
}

// ---------- 2. 美债（FRED） ----------
// 数据源：FRED 官方 API（圣路易斯联储），日频。未配 FRED_API_KEY 时显示「待配置」。

type FredSeries = {
  id: string;
  name: string;
  unit: string;
  frequency?: "daily" | "monthly" | "quarterly";
  value: number | null;
  date: string | null;
  releaseDate?: string | null;
  nextRelease?: string | null;
  marketTime?: string | null;
  status?: MarketStatus;
  history: { date: string; value: number }[];
  error?: boolean;
};

type FredRevision = {
  series: string;
  obsDate: string;
  oldValue: number;
  newValue: number;
  detectedAt: string;
};

function Sparkline({ history }: { history: { date: string; value: number }[] }) {
  if (history.length < 2) return null;
  const vals = history.map((h) => h.value);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = max - min || 1;
  const w = 160;
  const h = 36;
  const pts = vals
    .map((v, i) => `${((i / (vals.length - 1)) * w).toFixed(1)},${(h - 3 - ((v - min) / span) * (h - 6)).toFixed(1)}`)
    .join(" ");
  return (
    <svg width={w} height={h} style={{ display: "block", marginTop: 8 }}>
      <polyline points={pts} fill="none" stroke="#d6b46a" strokeWidth="1.5" />
    </svg>
  );
}

// FRED 系列名按 id 查词典（API 只返回中文名）；单位也随语言切换
//（中文模式：指数/十亿美元/千人；英文模式：Index/USD bn/thousands）。
const FRED_NAME_KEYS: Record<string, DictKey> = {
  DGS2: "ms.fred.DGS2",
  DGS10: "ms.fred.DGS10",
  DGS30: "ms.fred.DGS30",
  CPIAUCSL: "ms.fred.CPIAUCSL",
  CPILFESL: "ms.fred.CPILFESL",
  PCEPI: "ms.fred.PCEPI",
  PCEPILFE: "ms.fred.PCEPILFE",
  GDP: "ms.fred.GDP",
  UNRATE: "ms.fred.UNRATE",
  PAYEMS: "ms.fred.PAYEMS",
};

export function FredSection({ seriesIds }: { seriesIds?: string[] }) {
  const { t, locale } = useLanguage();
  const tRef = useRef(t);
  tRef.current = t;
  const [series, setSeries] = useState<FredSeries[]>([]);
  const [revisions, setRevisions] = useState<FredRevision[]>([]);
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const q = seriesIds ? `?series=${seriesIds.join(",")}` : "";
        const r = await fetch(`/api/fred${q}`);
        const d = await r.json();
        if (cancelled) return;
        setConfigured(d?.configured === true);
        if (d?.configured) {
          setSeries(Array.isArray(d?.series) ? d.series : []);
          setRevisions(Array.isArray(d?.revisions) ? d.revisions : []);
          setError(d?.error ?? "");
        }
      } catch {
        if (!cancelled) setError(tRef.current("ms.fredError"));
      }
    }
    load();
    const t = setInterval(load, 5 * 60 * 1000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [seriesIds]);
  if (configured === false) {
    return (
      <div className="notice">
        {t("ms.fredPending")}
      </div>
    );
  }
  if (error && series.length === 0) return <p className="loading">{error}</p>;
  // 修正列表只显示当前展示的系列（市场页只展示 DGS，修正几乎不发生，列表为空即不显示）。
  const shownRevisions = seriesIds ? revisions.filter((r) => seriesIds.includes(r.series)) : revisions;
  return (
    <div>
      <div className="grid grid-3">
        {series.map((s) => {
          const nameKey = FRED_NAME_KEYS[s.id];
          const label = nameKey ? t(nameKey) : s.name;
          const unit =
            locale === "en"
              ? s.unit === "指数"
                ? t("ms.fredUnit.index")
                : s.unit === "十亿美元"
                  ? t("ms.fredUnit.billionUsd")
                  : s.unit === "千人"
                    ? t("ms.fredUnit.thousand")
                    : s.unit
              : s.unit;
          return (
            <div key={s.id} className="card">
              <div className="metric-label" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                <span>
                  {label} · {s.id}
                </span>
                {s.status ? <StatusTag status={s.status} /> : null}
              </div>
              <div className="metric-value" style={{ fontSize: 22 }}>
                {s.value !== null ? fmt(s.value) : "—"}
                <span style={{ fontSize: 13, color: "#8a97a3" }}> {unit}</span>
              </div>
              <div className="muted" style={{ fontSize: 12 }}>
                {t("ms.obsDate")} {s.date ?? "—"}
                {s.frequency ? ` · ${t(`market.freq.${s.frequency}` as DictKey)}` : ""}
              </div>
              {s.releaseDate ? (
                <div className="muted" style={{ fontSize: 12 }}>
                  {t("market.releaseDate")}{" "}
                  {new Date(s.releaseDate).toLocaleDateString(locale === "zh" ? "zh-CN" : "en-US")}
                </div>
              ) : null}
              {s.nextRelease ? (
                <div className="muted" style={{ fontSize: 12 }}>
                  {t("market.nextRelease")}{" "}
                  {new Date(`${s.nextRelease}T00:00:00Z`).toLocaleDateString(locale === "zh" ? "zh-CN" : "en-US", { timeZone: "UTC" })}
                </div>
              ) : null}
              <Sparkline history={s.history.slice(-60)} />
            </div>
          );
        })}
      </div>
      <p className="muted" style={{ fontSize: 11, marginTop: 10 }}>
        {t("ms.fredNote")}
      </p>
      <p className="muted" style={{ fontSize: 11, marginTop: 6 }}>
        {t("macro.releaseDateNote")}
      </p>
      {shownRevisions.length > 0 ? (
        <div style={{ marginTop: 12 }}>
          <div className="metric-label">{t("macro.revisionsTitle")}</div>
          {shownRevisions.map((r, i) => {
            const nameKey = FRED_NAME_KEYS[r.series];
            const label = nameKey ? t(nameKey) : r.series;
            return (
              <div key={`${r.series}-${r.obsDate}-${i}`} className="muted" style={{ fontSize: 12 }}>
                {label} · {r.obsDate}：{fmt(r.oldValue)} → {fmt(r.newValue)}
                {"（"}
                {new Date(r.detectedAt).toLocaleDateString(locale === "zh" ? "zh-CN" : "en-US")}
                {"）"}
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

// ---------- 3. Crypto 全市场 ----------
// 数据源：Binance 公开接口（全部 USDT 现货对，按 24h 成交额取前 100 名）。
// 页面打开后每 60 秒刷新；快速轮询，可能延迟数秒至数分钟。
// 注意：BTC/ETH 的逐秒实时行情仍由上方的 MarketTicker（WebSocket）负责，本表不重复。

type CryptoRow = {
  symbol: string;
  base: string;
  price: number;
  changePercent: number;
  high: number;
  low: number;
  volume: number;
  quoteVolume: number;
  marketTime?: string | null;
  status?: MarketStatus;
};

export function CryptoTable({ watch }: { watch: ReturnType<typeof useWatchlist> }) {
  const { t } = useLanguage();
  const tRef = useRef(t);
  tRef.current = t;
  const [rows, setRows] = useState<CryptoRow[]>([]);
  const [q, setQ] = useState("");
  const [sortKey, setSortKey] = useState<"quoteVolume" | "changePercent" | "price">("quoteVolume");
  const [error, setError] = useState("");
  const [tableStatus, setTableStatus] = useState<MarketStatus | undefined>(undefined);
  const [fetchedAt, setFetchedAt] = useState("");
  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const r = await fetch("/api/crypto");
        const d = await r.json();
        if (!r.ok) throw new Error("crypto");
        if (cancelled) return;
        setRows(Array.isArray(d?.items) ? d.items : []);
        setTableStatus(d?.status);
        setFetchedAt(d?.fetchedAt ?? "");
        setError("");
      } catch {
        if (!cancelled) setError(tRef.current("ms.cryptoError"));
      }
    }
    load();
    const t = setInterval(load, 60 * 1000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, []);
  const filtered = useMemo(() => {
    const needle = q.trim().toUpperCase();
    const list = needle
      ? rows.filter((x) => x.symbol.includes(needle) || x.base.includes(needle))
      : rows;
    return [...list].sort((a, b) => {
      if (sortKey === "changePercent") return b.changePercent - a.changePercent;
      if (sortKey === "price") return b.price - a.price;
      return b.quoteVolume - a.quoteVolume;
    });
  }, [rows, q, sortKey]);
  return (
    <div>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginBottom: 8 }}>
        <input
          className="input"
          style={{ maxWidth: 260, margin: 0 }}
          placeholder={t("ms.searchCrypto")}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <select
          className="input"
          style={{ maxWidth: 180, margin: 0 }}
          value={sortKey}
          onChange={(e) => setSortKey(e.target.value as typeof sortKey)}
        >
          <option value="quoteVolume">{t("ms.sortVolume")}</option>
          <option value="changePercent">{t("ms.sortChange")}</option>
          <option value="price">{t("ms.sortPrice")}</option>
        </select>
        <span className="muted" style={{ fontSize: 12 }}>
          {t("ms.cryptoNote")}
        </span>
        <TableStatus status={tableStatus} fetchedAt={fetchedAt} />
      </div>
      {error ? <p className="loading">{error}</p> : null}
      <div style={{ overflowX: "auto" }}>
        <table className="table">
          <thead>
            <tr>
              <th>{t("ms.thWatch")}</th>
              <th>{t("ms.thPair")}</th>
              <th>{t("ms.thPrice")}</th>
              <th>{t("ms.thChange24h")}</th>
              <th>{t("ms.thHigh24h")}</th>
              <th>{t("ms.thLow24h")}</th>
              <th>{t("ms.thVol24h")}</th>
              <th>{t("ms.thTurn24h")}</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((x) => (
              <tr key={x.symbol}>
                <td>
                  <Star starred={watch.has(x.symbol, "crypto")} onClick={() => watch.toggle(x.symbol, "crypto")} />
                </td>
                <td>
                  <Link href={`/markets/${x.symbol}`} style={{ color: "inherit", textDecoration: "none" }}>
                    {x.symbol}
                  </Link>
                </td>
                <td>${fmt(x.price, x.price < 1 ? 4 : 2)}</td>
                <td><Change v={x.changePercent} /></td>
                <td>${fmt(x.high, x.high < 1 ? 4 : 2)}</td>
                <td>${fmt(x.low, x.low < 1 ? 4 : 2)}</td>
                <td>{fmt(x.volume, 0)}</td>
                <td>${fmt(x.quoteVolume, 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {filtered.length === 0 && !error ? <p className="loading">{t("ms.noMatchCoin")}</p> : null}
      <WatchHint watch={watch} />
    </div>
  );
}

// ---------- 4. 美股科技股 ----------
// 数据源：TradingView 公开报价。页面打开后每 60 秒刷新；快速轮询，可能延迟数秒至数分钟。

type UsRow = {
  symbol: string;
  name: string;
  nameEn?: string;
  price: number | null;
  changePercent: number | null;
  open: number | null;
  high: number | null;
  low: number | null;
  volume: number | null;
  marketCap: number | null;
  marketTime?: string | null;
  status?: MarketStatus;
};

export function UsStocksTable({ watch }: { watch: ReturnType<typeof useWatchlist> }) {
  const { t, locale } = useLanguage();
  const tRef = useRef(t);
  tRef.current = t;
  const [rows, setRows] = useState<UsRow[]>([]);
  const [q, setQ] = useState("");
  const [sortKey, setSortKey] = useState<"marketCap" | "changePercent" | "price">("marketCap");
  const [error, setError] = useState("");
  const [tableStatus, setTableStatus] = useState<MarketStatus | undefined>(undefined);
  const [fetchedAt, setFetchedAt] = useState("");
  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const r = await fetch("/api/usstocks");
        const d = await r.json();
        if (!r.ok) throw new Error("usstocks");
        if (cancelled) return;
        setRows(Array.isArray(d?.items) ? d.items : []);
        setTableStatus(d?.status);
        setFetchedAt(d?.fetchedAt ?? "");
        setError("");
      } catch {
        if (!cancelled) setError(tRef.current("ms.usError"));
      }
    }
    load();
    const t = setInterval(load, 60 * 1000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, []);
  const filtered = useMemo(() => {
    const needle = q.trim().toUpperCase();
    const list = needle
      ? rows.filter(
          (x) =>
            x.symbol.includes(needle) ||
            x.name.includes(q.trim()) ||
            (x.nameEn ?? "").toUpperCase().includes(needle),
        )
      : rows;
    return [...list].sort((a, b) => {
      if (sortKey === "changePercent") return (b.changePercent ?? -999) - (a.changePercent ?? -999);
      if (sortKey === "price") return (b.price ?? 0) - (a.price ?? 0);
      return (b.marketCap ?? 0) - (a.marketCap ?? 0);
    });
  }, [rows, q, sortKey]);
  return (
    <div>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginBottom: 8 }}>
        <input
          className="input"
          style={{ maxWidth: 260, margin: 0 }}
          placeholder={t("ms.searchUs")}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <select
          className="input"
          style={{ maxWidth: 180, margin: 0 }}
          value={sortKey}
          onChange={(e) => setSortKey(e.target.value as typeof sortKey)}
        >
          <option value="marketCap">{t("ms.sortMktCap")}</option>
          <option value="changePercent">{t("ms.sortChange")}</option>
          <option value="price">{t("ms.sortPrice")}</option>
        </select>
        <span className="muted" style={{ fontSize: 12 }}>
          {t("ms.usNote")}
        </span>
        <TableStatus status={tableStatus} fetchedAt={fetchedAt} />
      </div>
      {error ? <p className="loading">{error}</p> : null}
      <div style={{ overflowX: "auto" }}>
        <table className="table">
          <thead>
            <tr>
              <th>{t("ms.thWatch")}</th>
              <th>{t("ms.thTicker")}</th>
              <th>{t("ms.thName")}</th>
              <th>{t("ms.thPrice")}</th>
              <th>{t("ms.thChange")}</th>
              <th>{t("ms.thOpen")}</th>
              <th>{t("ms.thHigh")}</th>
              <th>{t("ms.thLow")}</th>
              <th>{t("ms.thVolume")}</th>
              <th>{t("ms.thMktCap")}</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((x) => (
              <tr key={x.symbol}>
                <td>
                  <Star starred={watch.has(x.symbol, "usstocks")} onClick={() => watch.toggle(x.symbol, "usstocks")} />
                </td>
                <td>
                  <Link href={`/markets/${x.symbol}`} style={{ color: "inherit", textDecoration: "none" }}>
                    {x.symbol}
                  </Link>
                </td>
                {/* Name 列：中文模式显示中文名，英文模式显示 Yahoo 的真实英文公司名 */}
                <td>{locale === "en" ? (x.nameEn ?? x.name) : x.name}</td>
                <td>${fmt(x.price)}</td>
                <td><Change v={x.changePercent} /></td>
                <td>${fmt(x.open)}</td>
                <td>${fmt(x.high)}</td>
                <td>${fmt(x.low)}</td>
                <td>{x.volume !== null ? fmt(x.volume, 0) : "—"}</td>
                <td>{fmtBig(x.marketCap)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {filtered.length === 0 && !error ? <p className="loading">{t("ms.noMatchStock")}</p> : null}
      <WatchHint watch={watch} />
    </div>
  );
}

// ---------- 5. A 股 ----------
// 数据源：雅虎（主）· 腾讯（备用）· 新浪（最后备用），断了自动切换。
// 雅虎约 15 分钟延迟，不提供成交额（显示 —）；页面打开后每 60 秒刷新。
// 涨幅榜 / 跌幅榜 / 成交额榜基于蓝筹样本池，非全市场排名。

type AshareRow = {
  code: string;
  name: string;
  price: number;
  change: number;
  changePercent: number;
  open: number;
  high: number;
  low: number;
  volume: number;
  amount: number | null;
  marketTime?: string | null;
  status?: MarketStatus;
};

type AshareData = {
  indices: AshareRow[];
  stocks: AshareRow[];
  topGainers: AshareRow[];
  topLosers: AshareRow[];
  topAmount: AshareRow[];
};

export function AsharesSection({ watch }: { watch: ReturnType<typeof useWatchlist> }) {
  const { t } = useLanguage();
  const tRef = useRef(t);
  tRef.current = t;
  const [data, setData] = useState<AshareData | null>(null);
  const [q, setQ] = useState("");
  const [error, setError] = useState("");
  const [tableStatus, setTableStatus] = useState<MarketStatus | undefined>(undefined);
  const [fetchedAt, setFetchedAt] = useState("");
  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const r = await fetch("/api/ashares");
        const d = await r.json();
        if (!r.ok) throw new Error("ashares");
        if (cancelled) return;
        setData(d);
        setTableStatus(d?.status);
        setFetchedAt(d?.fetchedAt ?? "");
        setError("");
      } catch {
        if (!cancelled) setError(tRef.current("ms.aError"));
      }
    }
    load();
    const t = setInterval(load, 60 * 1000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, []);
  const stocks = useMemo(() => {
    if (!data) return [];
    const needle = q.trim();
    if (!needle) return data.stocks;
    return data.stocks.filter((x) => x.name.includes(needle) || x.code.includes(needle.toLowerCase()));
  }, [data, q]);
  const board = (title: string, list: AshareRow[]) => (
    <div className="card">
      <div className="metric-label">{title}</div>
      {list.slice(0, 5).map((x) => (
        <div key={x.code} style={{ display: "flex", justifyContent: "space-between", padding: "7px 0", fontSize: 13 }}>
          <Link href={`/markets/${x.code}`} style={{ color: "inherit", textDecoration: "none" }}>
            {x.name}
          </Link>
          <span><Change v={x.changePercent} /></span>
        </div>
      ))}
    </div>
  );
  return (
    <div>
      {data ? (
        <div className="grid grid-4" style={{ marginBottom: 16 }}>
          {data.indices.map((x) => (
            <Link key={x.code} href={`/markets/${x.code}`} style={{ textDecoration: "none", color: "inherit" }}>
              <div className="card" style={{ cursor: "pointer", height: "100%" }}>
                <div className="metric-label">{x.name}</div>
                <div className="metric-value" style={{ fontSize: 20 }}>{fmt(x.price)}</div>
                <div className="market-change"><Change v={x.changePercent} /></div>
              </div>
            </Link>
          ))}
        </div>
      ) : null}
      <div className="grid grid-3" style={{ marginBottom: 16 }}>
        {data ? (
          <>
            {board(t("ms.gainers"), data.topGainers)}
            {board(t("ms.losers"), data.topLosers)}
            {board(t("ms.topAmount"), data.topAmount)}
          </>
        ) : null}
      </div>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginBottom: 8 }}>
        <input
          className="input"
          style={{ maxWidth: 260, margin: 0 }}
          placeholder={t("ms.searchA")}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <span className="muted" style={{ fontSize: 12 }}>
          {t("ms.aNote")}
        </span>
        <TableStatus status={tableStatus} fetchedAt={fetchedAt} />
      </div>
      {error ? <p className="loading">{error}</p> : null}
      <div style={{ overflowX: "auto" }}>
        <table className="table">
          <thead>
            <tr>
              <th>{t("ms.thWatch")}</th>
              <th>{t("ms.thCode")}</th>
              <th>{t("ms.thName")}</th>
              <th>{t("ms.thPrice")}</th>
              <th>{t("ms.thChangeAmt")}</th>
              <th>{t("ms.thChangePct")}</th>
              <th>{t("ms.thOpen")}</th>
              <th>{t("ms.thHigh")}</th>
              <th>{t("ms.thLow")}</th>
              <th>{t("ms.thVolLots")}</th>
              <th>{t("ms.thTurnCny")}</th>
            </tr>
          </thead>
          <tbody>
            {stocks.map((x) => (
              <tr key={x.code}>
                <td>
                  <Star starred={watch.has(x.code.toUpperCase(), "ashares")} onClick={() => watch.toggle(x.code.toUpperCase(), "ashares")} />
                </td>
                <td>{x.code}</td>
                <td>
                  <Link href={`/markets/${x.code}`} style={{ color: "inherit", textDecoration: "none" }}>
                    {x.name}
                  </Link>
                </td>
                <td>¥{fmt(x.price)}</td>
                <td className={x.change >= 0 ? "positive" : "negative"}>
                  {x.change >= 0 ? "+" : ""}{fmt(x.change)}
                </td>
                <td><Change v={x.changePercent} /></td>
                <td>¥{fmt(x.open)}</td>
                <td>¥{fmt(x.high)}</td>
                <td>¥{fmt(x.low)}</td>
                <td>{fmt(x.volume, 0)}</td>
                <td>{x.amount !== null && x.amount !== undefined ? `¥${fmt(x.amount, 0)}` : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {stocks.length === 0 && !error ? <p className="loading">{t("ms.noMatchStock")}</p> : null}
      <WatchHint watch={watch} />
    </div>
  );
}

// ---------- 6. 我的自选 ----------
// 读取 /api/watchlist，结合三类行情接口展示自选标的的最新价。未登录提示去登录。

type PricedWatch = { symbol: string; market: string; name: string; price: string; change: number | null; slug: string; status?: MarketStatus };

type OverviewRow = { id: string; name: string; price: number | null; changePercent: number | null; status?: MarketStatus };

export function WatchlistSection({ watch }: { watch: ReturnType<typeof useWatchlist> }) {
  const { t, locale } = useLanguage();
  const [priced, setPriced] = useState<PricedWatch[]>([]);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (!watch.me || watch.items.length === 0) {
      setPriced([]);
      return;
    }
    let cancelled = false;
    async function load() {
      setLoading(true);
      try {
        const [c, u, a, o] = await Promise.all([
          fetch("/api/crypto").then((r) => r.json()).catch(() => ({})),
          fetch("/api/usstocks").then((r) => r.json()).catch(() => ({})),
          fetch("/api/ashares").then((r) => r.json()).catch(() => ({})),
          fetch("/api/overview").then((r) => r.json()).catch(() => ({})),
        ]);
        if (cancelled) return;
        const out: PricedWatch[] = [];
        for (const item of watch.items) {
          if (item.market === "crypto") {
            const row = (c?.items ?? []).find((x: CryptoRow) => x.symbol === item.symbol);
            out.push({
              symbol: item.symbol,
              market: "crypto",
              name: row?.base ?? item.symbol,
              price: row ? `$${fmt(row.price, row.price < 1 ? 4 : 2)}` : "—",
              change: row?.changePercent ?? null,
              slug: item.symbol,
              status: row?.status,
            });
          } else if (item.market === "usstocks") {
            const row = (u?.items ?? []).find((x: UsRow) => x.symbol === item.symbol);
            out.push({
              symbol: item.symbol,
              market: "usstocks",
              // 英文模式显示 Yahoo 的真实英文公司名，中文模式显示中文名
              name: locale === "en" ? (row?.nameEn ?? row?.name ?? item.symbol) : (row?.name ?? item.symbol),
              price: row?.price !== null && row?.price !== undefined ? `$${fmt(row.price)}` : "—",
              change: row?.changePercent ?? null,
              slug: item.symbol,
              status: row?.status,
            });
          } else if (item.market === "global") {
            const row = (o?.items ?? []).find((x: OverviewRow) => x.id.toUpperCase() === item.symbol);
            // /api/overview 返回的名字是中文；英文模式用 instruments.ts 里的英文名
            const inst = resolveInstrument(item.symbol);
            const gname = inst?.nameEn && locale === "en" ? inst.nameEn : (row?.name ?? item.symbol);
            out.push({
              symbol: item.symbol,
              market: "global",
              name: gname,
              price: row ? fmt(row.price) : "—",
              change: row?.changePercent ?? null,
              slug: item.symbol.toLowerCase(),
              status: row?.status,
            });
          } else {
            const row = (a?.stocks ?? []).find((x: AshareRow) => x.code.toUpperCase() === item.symbol);
            out.push({
              symbol: item.symbol,
              market: "ashares",
              name: row?.name ?? item.symbol,
              price: row ? `¥${fmt(row.price)}` : "—",
              change: row?.changePercent ?? null,
              slug: item.symbol.toLowerCase(),
              status: row?.status,
            });
          }
        }
        setPriced(out);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    const t = setInterval(load, 60 * 1000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [watch.me, watch.items, locale]);
  if (!watch.loaded) return <p className="loading">{t("ms.watchLoading")}</p>;
  if (!watch.me) {
    return (
      <div className="notice">
        <b>{t("ms.watchNeedLogin")}</b>
        <a href="/auth" style={{ color: "#d6b46a" }}> {t("ms.watchLoginLink")}</a>
      </div>
    );
  }
  if (watch.items.length === 0) {
    return <p className="muted" style={{ fontSize: 13 }}>{t("ms.watchEmpty")}</p>;
  }
  // 渲染兜底：同一 (market, symbol) 只显示一行。即使 items 里因旧数据或竞态
  // 混入重复，表格也不会出现同一标的两行（两行共用 React key 还会让其中一
  // 行残留上一次拉取的价格，看起来价格/涨跌还不一样）。
  const seen = new Set<string>();
  const rows = priced.filter((x) => {
    const k = `${x.market}-${x.symbol}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  return (
    <div>
      {loading && priced.length === 0 ? <p className="loading">{t("ms.watchLoadingQuotes")}</p> : null}
      <div style={{ overflowX: "auto" }}>
        <table className="table">
          <thead>
            <tr>
              <th>{t("ms.thSymbol")}</th>
              <th>{t("ms.thMarket")}</th>
              <th>{t("ms.thPrice")}</th>
              <th>{t("ms.thChange")}</th>
              <th>{t("ms.thAction")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((x) => (
              <tr key={`${x.market}-${x.symbol}`}>
                <td>
                  <Link href={`/markets/${x.slug}`} style={{ color: "inherit", textDecoration: "none" }}>
                    {x.name} · {x.symbol}
                  </Link>
                </td>
                <td>{x.market === "crypto" ? "Crypto" : x.market === "usstocks" ? t("ms.marketUs") : x.market === "global" ? t("ms.marketGlobal") : t("ms.marketA")}</td>
                <td>
                  {x.price}
                  {x.status && x.status !== "LIVE" ? (
                    <span style={{ marginLeft: 6 }}>
                      <StatusTag status={x.status} />
                    </span>
                  ) : null}
                </td>
                <td><Change v={x.change} /> <span className="muted" style={{ fontSize: 11 }}>· {x.market === "crypto" ? t("market.change24h") : t("market.changeToday")}</span></td>
                <td>
                  <button
                    type="button"
                    className="auth-link"
                    onClick={() => watch.toggle(x.symbol, x.market)}
                  >
                    {t("ms.remove")}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
