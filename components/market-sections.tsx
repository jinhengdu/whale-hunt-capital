"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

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
  const { me, loaded } = useMe();
  const [items, setItems] = useState<WatchItem[]>([]);
  const [notice, setNotice] = useState("");
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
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
        showNotice("请先登录再收藏自选");
        return "login";
      }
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
            : [...prev, { symbol, market }],
        );
        return "ok";
      }
      showNotice("加入自选失败，请稍后再试");
      return "error";
    },
    [me, has, showNotice],
  );
  return { me, loaded, items, has, toggle, refresh, notice };
}

// 自选提示：未登录时显示显眼的登录引导；点星星失败时显示错误提示。
// 放在每张行情表下方，替代原来只有一行小灰字的提示。
function WatchHint({ watch }: { watch: ReturnType<typeof useWatchlist> }) {
  if (watch.notice) {
    return (
      <div className="notice" style={{ marginTop: 10 }}>
        {watch.notice} <a href="/auth" style={{ color: "#d6b46a" }}>去登录 / 注册 →</a>
      </div>
    );
  }
  if (!watch.me && watch.loaded) {
    return (
      <div className="notice" style={{ marginTop: 10 }}>
        ☆ 收藏自选需要先登录：登录后点表里的 ☆ 即可收藏，收藏后在「我的自选」查看实时价格。
        <a href="/auth" style={{ color: "#d6b46a" }}> 去登录 / 注册 →</a>
      </div>
    );
  }
  return null;
}

function Star({ starred, onClick }: { starred: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={starred ? "取消自选" : "加入自选"}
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
  return n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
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

// ---------- 1. 贵金属与指数锚点卡片 ----------
// 数据源：Yahoo Finance 公开报价（GC=F、SI=F、DX-Y.NYB、^GSPC、^IXIC、^DJI）。
// 盘中报价，页面打开后每 30 秒刷新；快速轮询，可能延迟数秒至数分钟。

type OverviewItem = {
  symbol: string;
  name: string;
  price: number | null;
  change: number | null;
  changePercent: number | null;
};

export function OverviewCards() {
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
        setAsOf(d?.asOf ?? "");
        setError("");
      } catch {
        if (!cancelled) setError("盘中报价暂不可用");
      }
    }
    load();
    const t = setInterval(load, 30 * 1000);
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
  if (error && items.length === 0) return <p className="loading">{error}</p>;
  return (
    <div>
      <div className="grid grid-3" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(150px,1fr))" }}>
        {items.map((x) => (
          <div key={x.symbol} className="card">
            <div className="metric-label">{x.name}</div>
            <div className="metric-value" style={{ fontSize: 20 }}>
              {x.symbol === "DXY" ? fmt(x.price) : fmt(x.price)}
            </div>
            <div className="market-change">
              <Change v={x.changePercent} /> {x.change !== null ? `(${x.change >= 0 ? "+" : ""}${fmt(x.change)})` : ""}
            </div>
          </div>
        ))}
        <div className="card">
          <div className="metric-label">金银比（金价 ÷ 银价）</div>
          <div className="metric-value" style={{ fontSize: 20 }}>{ratio ? fmt(ratio) : "—"}</div>
          <div className="market-change muted">黄金相对白银的倍数</div>
        </div>
      </div>
      <p className="muted" style={{ fontSize: 11, marginTop: 10 }}>
        盘中报价 · Yahoo Finance 公开报价 · 每 30 秒刷新 · 快速轮询，可能延迟数秒至数分钟
        {asOf ? ` · 更新于 ${new Date(asOf).toLocaleString("zh-CN", { hour12: false })}` : ""}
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
  value: number | null;
  date: string | null;
  history: { date: string; value: number }[];
  error?: boolean;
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

export function FredSection({ seriesIds }: { seriesIds?: string[] }) {
  const [series, setSeries] = useState<FredSeries[]>([]);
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
          setError(d?.error ?? "");
        }
      } catch {
        if (!cancelled) setError("FRED 数据暂不可用");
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
        美债收益率与宏观数据「待配置」——尚未配置 FRED_API_KEY（免费注册即可获得）。
        配置后此处自动显示最新观测值。FRED 日频 · 按观测日期展示。
      </div>
    );
  }
  if (error && series.length === 0) return <p className="loading">{error}</p>;
  return (
    <div>
      <div className="grid grid-3">
        {series.map((s) => (
          <div key={s.id} className="card">
            <div className="metric-label">
              {s.name} · {s.id}
            </div>
            <div className="metric-value" style={{ fontSize: 22 }}>
              {s.value !== null ? fmt(s.value) : "—"}
              <span style={{ fontSize: 13, color: "#8a97a3" }}> {s.unit}</span>
            </div>
            <div className="muted" style={{ fontSize: 12 }}>
              观测日期 {s.date ?? "—"}
            </div>
            <Sparkline history={s.history.slice(-60)} />
          </div>
        ))}
      </div>
      <p className="muted" style={{ fontSize: 11, marginTop: 10 }}>
        FRED 日频 · 按观测日期展示 · 圣路易斯联储官方数据 · 每 5 分钟刷新
      </p>
    </div>
  );
}

// ---------- 3. Crypto 全市场 ----------
// 数据源：Binance 公开接口（全部 USDT 现货对，按 24h 成交额取前 100 名）。
// 页面打开后每 30 秒刷新；快速轮询，可能延迟数秒至数分钟。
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
};

export function CryptoTable({ watch }: { watch: ReturnType<typeof useWatchlist> }) {
  const [rows, setRows] = useState<CryptoRow[]>([]);
  const [q, setQ] = useState("");
  const [sortKey, setSortKey] = useState<"quoteVolume" | "changePercent" | "price">("quoteVolume");
  const [error, setError] = useState("");
  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const r = await fetch("/api/crypto");
        const d = await r.json();
        if (!r.ok) throw new Error("crypto");
        if (cancelled) return;
        setRows(Array.isArray(d?.items) ? d.items : []);
        setError("");
      } catch {
        if (!cancelled) setError("Crypto 行情暂不可用");
      }
    }
    load();
    const t = setInterval(load, 30 * 1000);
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
          placeholder="搜索币种，如 BTC / SOL"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <select
          className="input"
          style={{ maxWidth: 180, margin: 0 }}
          value={sortKey}
          onChange={(e) => setSortKey(e.target.value as typeof sortKey)}
        >
          <option value="quoteVolume">按 24h 成交额排序</option>
          <option value="changePercent">按 24h 涨跌幅排序</option>
          <option value="price">按价格排序</option>
        </select>
        <span className="muted" style={{ fontSize: 12 }}>
          Binance · USDT 现货 · 24h 成交额前 100 · 每 30 秒刷新
        </span>
      </div>
      {error ? <p className="loading">{error}</p> : null}
      <div style={{ overflowX: "auto" }}>
        <table className="table">
          <thead>
            <tr>
              <th>自选</th>
              <th>交易对</th>
              <th>现价</th>
              <th>24h 涨跌</th>
              <th>24h 最高</th>
              <th>24h 最低</th>
              <th>24h 成交量</th>
              <th>24h 成交额</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((x) => (
              <tr key={x.symbol}>
                <td>
                  <Star starred={watch.has(x.symbol, "crypto")} onClick={() => watch.toggle(x.symbol, "crypto")} />
                </td>
                <td>{x.symbol}</td>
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
      {filtered.length === 0 && !error ? <p className="loading">暂无匹配币种</p> : null}
      <WatchHint watch={watch} />
    </div>
  );
}

// ---------- 4. 美股科技股 ----------
// 数据源：TradingView 公开报价。页面打开后每 20 秒刷新；快速轮询，可能延迟数秒至数分钟。

type UsRow = {
  symbol: string;
  name: string;
  price: number | null;
  changePercent: number | null;
  open: number | null;
  high: number | null;
  low: number | null;
  volume: number | null;
  marketCap: number | null;
};

export function UsStocksTable({ watch }: { watch: ReturnType<typeof useWatchlist> }) {
  const [rows, setRows] = useState<UsRow[]>([]);
  const [q, setQ] = useState("");
  const [sortKey, setSortKey] = useState<"marketCap" | "changePercent" | "price">("marketCap");
  const [error, setError] = useState("");
  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const r = await fetch("/api/usstocks");
        const d = await r.json();
        if (!r.ok) throw new Error("usstocks");
        if (cancelled) return;
        setRows(Array.isArray(d?.items) ? d.items : []);
        setError("");
      } catch {
        if (!cancelled) setError("美股科技股行情暂不可用");
      }
    }
    load();
    const t = setInterval(load, 20 * 1000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, []);
  const filtered = useMemo(() => {
    const needle = q.trim().toUpperCase();
    const list = needle
      ? rows.filter((x) => x.symbol.includes(needle) || x.name.includes(q.trim()))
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
          placeholder="搜索代码或中文名，如 NVDA / 英伟达"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <select
          className="input"
          style={{ maxWidth: 180, margin: 0 }}
          value={sortKey}
          onChange={(e) => setSortKey(e.target.value as typeof sortKey)}
        >
          <option value="marketCap">按市值排序</option>
          <option value="changePercent">按涨跌幅排序</option>
          <option value="price">按价格排序</option>
        </select>
        <span className="muted" style={{ fontSize: 12 }}>
          TradingView 公开报价 · 每 20 秒刷新 · 快速轮询，可能延迟数秒至数分钟
        </span>
      </div>
      {error ? <p className="loading">{error}</p> : null}
      <div style={{ overflowX: "auto" }}>
        <table className="table">
          <thead>
            <tr>
              <th>自选</th>
              <th>代码</th>
              <th>名称</th>
              <th>现价</th>
              <th>涨跌</th>
              <th>开盘</th>
              <th>最高</th>
              <th>最低</th>
              <th>成交量</th>
              <th>市值</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((x) => (
              <tr key={x.symbol}>
                <td>
                  <Star starred={watch.has(x.symbol, "usstocks")} onClick={() => watch.toggle(x.symbol, "usstocks")} />
                </td>
                <td>{x.symbol}</td>
                <td>{x.name}</td>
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
      {filtered.length === 0 && !error ? <p className="loading">暂无匹配个股</p> : null}
      <WatchHint watch={watch} />
    </div>
  );
}

// ---------- 5. A 股 ----------
// 数据源：新浪财经公开行情。页面打开后每 20 秒刷新；快速轮询，可能延迟数秒至数分钟。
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
  amount: number;
};

type AshareData = {
  indices: AshareRow[];
  stocks: AshareRow[];
  topGainers: AshareRow[];
  topLosers: AshareRow[];
  topAmount: AshareRow[];
};

export function AsharesSection({ watch }: { watch: ReturnType<typeof useWatchlist> }) {
  const [data, setData] = useState<AshareData | null>(null);
  const [q, setQ] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const r = await fetch("/api/ashares");
        const d = await r.json();
        if (!r.ok) throw new Error("ashares");
        if (cancelled) return;
        setData(d);
        setError("");
      } catch {
        if (!cancelled) setError("A 股行情暂不可用");
      }
    }
    load();
    const t = setInterval(load, 20 * 1000);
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
          <span>{x.name}</span>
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
            <div key={x.code} className="card">
              <div className="metric-label">{x.name}</div>
              <div className="metric-value" style={{ fontSize: 20 }}>{fmt(x.price)}</div>
              <div className="market-change"><Change v={x.changePercent} /></div>
            </div>
          ))}
        </div>
      ) : null}
      <div className="grid grid-3" style={{ marginBottom: 16 }}>
        {data ? (
          <>
            {board("涨幅榜 · 样本池", data.topGainers)}
            {board("跌幅榜 · 样本池", data.topLosers)}
            {board("成交额榜 · 样本池", data.topAmount)}
          </>
        ) : null}
      </div>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginBottom: 8 }}>
        <input
          className="input"
          style={{ maxWidth: 260, margin: 0 }}
          placeholder="搜索名称或代码，如 茅台 / 600519"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <span className="muted" style={{ fontSize: 12 }}>
          新浪财经公开行情 · 每 20 秒刷新 · 快速轮询，可能延迟数秒至数分钟 · 榜单基于蓝筹样本池，非全市场排名
        </span>
      </div>
      {error ? <p className="loading">{error}</p> : null}
      <div style={{ overflowX: "auto" }}>
        <table className="table">
          <thead>
            <tr>
              <th>自选</th>
              <th>代码</th>
              <th>名称</th>
              <th>现价</th>
              <th>涨跌</th>
              <th>涨跌幅</th>
              <th>开盘</th>
              <th>最高</th>
              <th>最低</th>
              <th>成交量（手）</th>
              <th>成交额（元）</th>
            </tr>
          </thead>
          <tbody>
            {stocks.map((x) => (
              <tr key={x.code}>
                <td>
                  <Star starred={watch.has(x.code.toUpperCase(), "ashares")} onClick={() => watch.toggle(x.code.toUpperCase(), "ashares")} />
                </td>
                <td>{x.code}</td>
                <td>{x.name}</td>
                <td>¥{fmt(x.price)}</td>
                <td className={x.change >= 0 ? "positive" : "negative"}>
                  {x.change >= 0 ? "+" : ""}{fmt(x.change)}
                </td>
                <td><Change v={x.changePercent} /></td>
                <td>¥{fmt(x.open)}</td>
                <td>¥{fmt(x.high)}</td>
                <td>¥{fmt(x.low)}</td>
                <td>{fmt(x.volume, 0)}</td>
                <td>¥{fmt(x.amount, 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {stocks.length === 0 && !error ? <p className="loading">暂无匹配个股</p> : null}
      <WatchHint watch={watch} />
    </div>
  );
}

// ---------- 6. 我的自选 ----------
// 读取 /api/watchlist，结合三类行情接口展示自选标的的最新价。未登录提示去登录。

type PricedWatch = { symbol: string; market: string; name: string; price: string; change: number | null };

export function WatchlistSection({ watch }: { watch: ReturnType<typeof useWatchlist> }) {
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
        const [c, u, a] = await Promise.all([
          fetch("/api/crypto").then((r) => r.json()).catch(() => ({})),
          fetch("/api/usstocks").then((r) => r.json()).catch(() => ({})),
          fetch("/api/ashares").then((r) => r.json()).catch(() => ({})),
        ]);
        if (cancelled) return;
        const out: PricedWatch[] = [];
        for (const item of watch.items) {
          if (item.market === "crypto") {
            const row = (c?.items ?? []).find((x: CryptoRow) => x.symbol === item.symbol);
            out.push({
              symbol: item.symbol,
              market: "Crypto",
              name: row?.base ?? item.symbol,
              price: row ? `$${fmt(row.price, row.price < 1 ? 4 : 2)}` : "—",
              change: row?.changePercent ?? null,
            });
          } else if (item.market === "usstocks") {
            const row = (u?.items ?? []).find((x: UsRow) => x.symbol === item.symbol);
            out.push({
              symbol: item.symbol,
              market: "美股科技股",
              name: row?.name ?? item.symbol,
              price: row?.price !== null && row?.price !== undefined ? `$${fmt(row.price)}` : "—",
              change: row?.changePercent ?? null,
            });
          } else {
            const row = (a?.stocks ?? []).find((x: AshareRow) => x.code.toUpperCase() === item.symbol);
            out.push({
              symbol: item.symbol,
              market: "A 股",
              name: row?.name ?? item.symbol,
              price: row ? `¥${fmt(row.price)}` : "—",
              change: row?.changePercent ?? null,
            });
          }
        }
        setPriced(out);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    const t = setInterval(load, 30 * 1000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [watch.me, watch.items]);
  if (!watch.loaded) return <p className="loading">正在读取登录状态…</p>;
  if (!watch.me) {
    return (
      <div className="notice">
        <b>自选需要登录。</b>登录后，在下方 crypto / 美股科技股 / A 股表上点 ★ 即可收藏，收藏后这里会实时显示价格与涨跌。
        <a href="/auth" style={{ color: "#d6b46a" }}> 去登录 / 注册 →</a>
      </div>
    );
  }
  if (watch.items.length === 0) {
    return <p className="muted" style={{ fontSize: 13 }}>暂无自选。在下方 crypto / 美股科技股 / A 股表上点 ★ 即可收藏。</p>;
  }
  return (
    <div>
      {loading && priced.length === 0 ? <p className="loading">正在加载自选行情…</p> : null}
      <div style={{ overflowX: "auto" }}>
        <table className="table">
          <thead>
            <tr>
              <th>标的</th>
              <th>市场</th>
              <th>现价</th>
              <th>涨跌</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {priced.map((x) => (
              <tr key={`${x.market}-${x.symbol}`}>
                <td>{x.name} · {x.symbol}</td>
                <td>{x.market}</td>
                <td>{x.price}</td>
                <td><Change v={x.change} /></td>
                <td>
                  <button
                    type="button"
                    className="auth-link"
                    onClick={() => watch.toggle(x.symbol, x.market === "Crypto" ? "crypto" : x.market === "美股科技股" ? "usstocks" : "ashares")}
                  >
                    移除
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
