"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  createChart,
  CandlestickSeries,
  LineSeries,
  ColorType,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from "lightweight-charts";
import { useLanguage, type DictKey } from "@/lib/i18n";
import { resolveInstrument } from "@/lib/instruments";
import { useWatchlist } from "@/components/market-sections";
import { fmtMarketTime, StatusTag } from "@/components/market-status";
import type { MarketStatus } from "@/lib/market/normalize";

// 品种详情页：市场数据里的卡片 / 列表名点进来。
// 大字现价与涨跌、今开/最高/最低/昨收/成交量/市值/RSI，
// 近 1 个月 / 3 个月 / 6 个月 / 1 年日线走势图（收盘价 K 线 + MA20/MA50）与区间统计，
// 详情页里可直接加自选 / 取消自选（调现有 /api/watchlist，未登录提示登录）。
// 数据走 /api/history（crypto 用 Binance K 线，其余用 Yahoo 真实日线），拿不到就显示暂无数据。

const RANGES: { id: string; key: DictKey }[] = [
  { id: "1mo", key: "detail.range1m" },
  { id: "3mo", key: "detail.range3m" },
  { id: "6mo", key: "detail.range6m" },
  { id: "1y", key: "detail.range1y" },
];

type Bar = {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number | null;
};

type History = {
  slug: string;
  kind: string;
  symbol: string;
  name: string;
  currency: string;
  price: number;
  change: number | null;
  changePercent: number | null;
  change24h?: number | null;
  open: number;
  high: number;
  low: number;
  prevClose: number | null;
  volume: number | null;
  marketCap: number | null;
  rsi: number | null;
  bars: Bar[];
  source: string;
  marketTime?: string | null;
  fetchedAt?: string;
  status?: MarketStatus;
  asOf: string;
};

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

function ma(closes: number[], period: number): (number | null)[] {
  return closes.map((_, i) => {
    if (i < period - 1) return null;
    let sum = 0;
    for (let j = i - period + 1; j <= i; j++) sum += closes[j];
    return sum / period;
  });
}

export default function InstrumentDetail() {
  const { t, locale } = useLanguage();
  const params = useParams();
  const rawSlug = decodeURIComponent(String(params?.slug ?? ""));
  const inst = useMemo(() => resolveInstrument(rawSlug), [rawSlug]);
  const [range, setRange] = useState("3mo");
  const [data, setData] = useState<History | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const watch = useWatchlist();

  const chartRef = useRef<IChartApi | null>(null);
  const candleRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const ma20Ref = useRef<ISeriesApi<"Line"> | null>(null);
  const ma50Ref = useRef<ISeriesApi<"Line"> | null>(null);
  const roRef = useRef<ResizeObserver | null>(null);
  const dataRef = useRef<History | null>(null);
  dataRef.current = data;
  // 回调 ref 只在 paintChart 变化时重建，闭包里的 locale 会过期；
  // 用 ref 存当前语言，创建图表时取最新的。
  const localeRef = useRef(locale);
  localeRef.current = locale;

  // 语言切换时更新已创建图表的本地化，X 轴日期标签跟着变。
  useEffect(() => {
    chartRef.current?.applyOptions({
      localization: { locale: locale === "en" ? "en-US" : "zh-CN" },
    });
  }, [locale]);

  // 把日线画到图表上（K 线 + MA20/MA50）。
  const paintChart = useCallback((d: History) => {
    if (!candleRef.current || !ma20Ref.current || !ma50Ref.current || !chartRef.current) return;
    const toTs = (date: string) => Math.floor(Date.parse(`${date}T00:00:00Z`) / 1000) as UTCTimestamp;
    candleRef.current.setData(
      d.bars.map((b) => ({ time: toTs(b.date), open: b.open, high: b.high, low: b.low, close: b.close })),
    );
    const closes = d.bars.map((b) => b.close);
    const ma20 = ma(closes, 20);
    const ma50 = ma(closes, 50);
    ma20Ref.current.setData(
      d.bars
        .map((b, i) => (ma20[i] === null ? null : { time: toTs(b.date), value: ma20[i] as number }))
        .filter((x): x is { time: UTCTimestamp; value: number } => x !== null),
    );
    ma50Ref.current.setData(
      d.bars
        .map((b, i) => (ma50[i] === null ? null : { time: toTs(b.date), value: ma50[i] as number }))
        .filter((x): x is { time: UTCTimestamp; value: number } => x !== null),
    );
    chartRef.current.timeScale().fitContent();
  }, []);

  // 图表容器只在数据加载后才渲染（loading 分支没有它），所以不能在挂载时创建图表；
  // 用回调 ref：容器挂载时创建图表（数据若已到就立即画上），卸载时销毁。
  // 之前挂载时创建的方式导致 wrapRef.current 为 null、图表从未创建，图表区一直空白。
  const chartContainerRef = useCallback((el: HTMLDivElement | null) => {
    if (!el) {
      if (roRef.current) {
        roRef.current.disconnect();
        roRef.current = null;
      }
      if (chartRef.current) {
        chartRef.current.remove();
        chartRef.current = null;
        candleRef.current = null;
        ma20Ref.current = null;
        ma50Ref.current = null;
      }
      return;
    }
    if (chartRef.current) return;
    const chart = createChart(el, {
      width: el.clientWidth,
      height: 320,
      layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: "#8a97a3" },
      grid: { vertLines: { color: "#1b2731" }, horzLines: { color: "#1b2731" } },
      rightPriceScale: { borderColor: "#2a3742" },
      timeScale: { borderColor: "#2a3742", timeVisible: false },
      // 图表默认用 navigator.language 做本地化，浏览器是中文时英文模式下 X 轴
      // 日期标签仍是中文；改成跟界面语言走：中文 zh-CN，英文 en-US。
      localization: { locale: localeRef.current === "en" ? "en-US" : "zh-CN" },
    });
    const candle = chart.addSeries(CandlestickSeries, {
      upColor: "#2fbf71",
      downColor: "#e5484d",
      wickUpColor: "#2fbf71",
      wickDownColor: "#e5484d",
      borderVisible: false,
    });
    const ma20 = chart.addSeries(LineSeries, { color: "#d6b46a", lineWidth: 1 });
    const ma50 = chart.addSeries(LineSeries, { color: "#5b8def", lineWidth: 1 });
    chartRef.current = chart;
    candleRef.current = candle;
    ma20Ref.current = ma20;
    ma50Ref.current = ma50;
    const ro = new ResizeObserver(() => {
      chart.applyOptions({ width: el.clientWidth, height: 320 });
    });
    ro.observe(el);
    roRef.current = ro;
    const d = dataRef.current;
    if (d) paintChart(d);
  }, [paintChart]);

  useEffect(() => {
    if (!inst) {
      setLoading(false);
      setData(null);
      setError("");
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError("");
    async function load() {
      try {
        const r = await fetch(`/api/history?slug=${encodeURIComponent(inst!.slug)}&range=${range}`);
        const d = await r.json();
        if (!r.ok) throw new Error("history");
        if (cancelled) return;
        setData(d as History);
        setError("");
      } catch {
        if (!cancelled) {
          setData(null);
          setError("noData");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    const timer = setInterval(load, 5 * 60 * 1000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [inst, range]);

  useEffect(() => {
    if (!data) return;
    paintChart(data);
  }, [data, paintChart]);

  const rangeStats = useMemo(() => {
    if (!data || data.bars.length === 0) return null;
    const first = data.bars[0].close;
    const last = data.bars[data.bars.length - 1].close;
    const high = Math.max(...data.bars.map((b) => b.high));
    const low = Math.min(...data.bars.map((b) => b.low));
    return { change: last - first, changePercent: first ? ((last - first) / first) * 100 : 0, high, low };
  }, [data]);

  if (!inst) {
    return (
      <div className="container">
        <div className="page-head">
          <Link href="/markets" className="auth-link">← {t("detail.back")}</Link>
          <h1 style={{ marginTop: 12 }}>{t("detail.notFound")}</h1>
        </div>
      </div>
    );
  }

  const starred = watch.has(inst.symbol, inst.kind);
  const priceDigits = inst.kind === "crypto" && data && data.price < 1 ? 4 : 2;
  const cur = data?.currency ?? inst.currency;

  // 全球品种的标题要随语言切换：/api/history 返回的 name 是中文名（刻意不用
  // Yahoo 的期货合约名），英文模式用 instruments.ts 里的英文名；其他品种
  //（美股/A 股/crypto）用接口返回的真实名（Yahoo 公司名 / 币对名）。
  const displayName =
    inst.kind === "global"
      ? locale === "en"
        ? inst.nameEn ?? inst.name
        : inst.name
      : data?.name ?? inst.name;

  const stat = (label: string, value: string) => (
    <div className="card">
      <div className="metric-label">{label}</div>
      <div className="metric-value" style={{ fontSize: 18 }}>{value}</div>
    </div>
  );

  return (
    <div className="container">
      <div className="page-head">
        <Link href="/markets" className="auth-link">← {t("detail.back")}</Link>
        <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginTop: 12 }}>
          <div>
            <div className="eyebrow">{inst.kind === "global" ? "METALS & INDICES" : inst.kind.toUpperCase()}</div>
            <h1 style={{ margin: "4px 0" }}>{displayName}</h1>
            <div className="muted" style={{ fontSize: 13 }}>
              {inst.symbol}
              {data ? ` · ${t("detail.source")} ${data.source}` : ""}
            </div>
          </div>
          {/* 自选按钮：登录后可加/取消；未登录点按提示登录 */}
          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 6 }}>
            <button
              type="button"
              className={`auth-tab${starred ? " active" : ""}`}
              style={{ fontSize: 14, padding: "10px 18px" }}
              onClick={() => watch.toggle(inst.symbol, inst.kind)}
            >
              {starred ? `★ ${t("detail.removeWatch")}` : `☆ ${t("detail.addWatch")}`}
            </button>
            {!watch.me && watch.loaded ? (
              <span className="muted" style={{ fontSize: 12 }}>
                {t("detail.watchLogin")} <a href="/auth" style={{ color: "#d6b46a" }}>{t("ms.watchLoginLink")}</a>
              </span>
            ) : null}
            {watch.notice ? (
              <span className="muted" style={{ fontSize: 12 }}>
                {watch.notice}
                {/* 只有未登录时的提示才需要登录链接；已登录后失败是服务端问题，不应再提示去登录 */}
                {!watch.me ? (
                  <> <a href="/auth" style={{ color: "#d6b46a" }}>{t("ms.watchLoginLink")}</a></>
                ) : null}
              </span>
            ) : null}
          </div>
        </div>
      </div>

      {loading ? (
        <p className="loading">{t("detail.loading")}</p>
      ) : error || !data ? (
        <p className="loading">{t("detail.noData")}</p>
      ) : (
        <>
          <div className="section" style={{ paddingTop: 0 }}>
            <div style={{ display: "flex", alignItems: "baseline", gap: 14, flexWrap: "wrap" }}>
              <span style={{ fontSize: 40, fontWeight: 800, letterSpacing: "-0.02em" }}>
                {cur}{fmt(data.price, priceDigits)}
              </span>
              {/* 涨跌幅缺省时（昨收拿不到，如单根日线且腾讯也补不上）显示 —，不拼出 "+—%" */}
              {data.changePercent === null || data.change === null ? (
                <span style={{ fontSize: 18, fontWeight: 700 }}>—</span>
              ) : (
                <span className={data.changePercent >= 0 ? "positive" : "negative"} style={{ fontSize: 18, fontWeight: 700 }}>
                  {data.changePercent >= 0 ? "+" : ""}{fmt(data.changePercent)}% ({data.change >= 0 ? "+" : ""}{cur}{fmt(data.change, priceDigits)})
                </span>
              )}
              <span className="muted" style={{ fontSize: 12, fontWeight: 400 }}>{t("market.changeToday")}</span>
              {data.status ? <StatusTag status={data.status} /> : null}
            </div>
            <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>
              {t("market.marketTime")} {fmtMarketTime(data.marketTime, locale)}
              {data.status === "STALE" || data.status === "ERROR" ? (
                <span style={{ color: "#e5484d", marginLeft: 8 }}>{t("market.staleNote")}</span>
              ) : null}
            </div>
            <div className="grid grid-3" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(140px,1fr))", marginTop: 18 }}>
              {stat(t("detail.open"), `${cur}${fmt(data.open, priceDigits)}`)}
              {stat(t("detail.high"), `${cur}${fmt(data.high, priceDigits)}`)}
              {stat(t("detail.low"), `${cur}${fmt(data.low, priceDigits)}`)}
              {stat(t("detail.prevClose"), data.prevClose !== null ? `${cur}${fmt(data.prevClose, priceDigits)}` : "—")}
              {stat(t("detail.volume"), data.volume !== null ? fmt(data.volume, 0) : "—")}
              {stat(t("detail.marketCap"), data.marketCap !== null ? fmtBig(data.marketCap) : "—")}
              {stat(t("detail.rsi"), data.rsi !== null ? fmt(data.rsi, 1) : "—")}
            </div>
          </div>

          <div className="section">
            <div className="section-head">
              <div>
                <div className="eyebrow">DAILY CHART</div>
                <h2>{t("detail.chartTitle")}</h2>
              </div>
              <span className="tag">{t("detail.chartNote")}</span>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
              {RANGES.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  className={`auth-tab${range === r.id ? " active" : ""}`}
                  onClick={() => setRange(r.id)}
                >
                  {t(r.key)}
                </button>
              ))}
            </div>
            <div ref={chartContainerRef} style={{ width: "100%", height: 320 }} />
            {rangeStats ? (
              <div className="grid grid-3" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(140px,1fr))", marginTop: 16 }}>
                {stat(
                  t("detail.rangeChange"),
                  `${rangeStats.changePercent >= 0 ? "+" : ""}${fmt(rangeStats.changePercent)}%`,
                )}
                {stat(t("detail.rangeHigh"), `${cur}${fmt(rangeStats.high, priceDigits)}`)}
                {stat(t("detail.rangeLow"), `${cur}${fmt(rangeStats.low, priceDigits)}`)}
              </div>
            ) : null}
            <p className="muted" style={{ fontSize: 11, marginTop: 10 }}>
              {t("detail.source")} {data.source}
              {` · ${t("detail.updatedAt")} ${new Date(data.asOf).toLocaleString(locale === "zh" ? "zh-CN" : "en-US", { hour12: false })}`}
            </p>
          </div>
        </>
      )}
    </div>
  );
}
