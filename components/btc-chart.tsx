"use client";

import { useEffect, useRef, useState } from "react";
import {
  createChart,
  CandlestickSeries,
  ColorType,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from "lightweight-charts";
import { useLanguage } from "@/lib/i18n";

// BTC / ETH 日线 K 线图：经本站 /api/klines 代理拉取 Binance 公开 K 线（90 天日线），
// 不需要任何 Key，国内不翻墙也能打开。盘中不逐秒更新——日线按收盘价变化，刷新周期 5 分钟。
const SYMBOLS = ["BTCUSDT", "ETHUSDT"] as const;

type Kline = [number, string, string, string, string];

export function BtcChart() {
  const { t, locale } = useLanguage();
  const tRef = useRef(t);
  tRef.current = t;
  // 创建图表的 effect 只在挂载时跑一次，闭包里的 locale 会过期；
  // 用 ref 存当前语言，创建图表时取最新的。
  const localeRef = useRef(locale);
  localeRef.current = locale;
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const [symbol, setSymbol] = useState<(typeof SYMBOLS)[number]>("BTCUSDT");
  const [error, setError] = useState("");

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const chart = createChart(el, {
      width: el.clientWidth,
      height: 320,
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: "#8a97a3",
      },
      grid: {
        vertLines: { color: "#1b2731" },
        horzLines: { color: "#1b2731" },
      },
      rightPriceScale: { borderColor: "#2a3742" },
      timeScale: { borderColor: "#2a3742", timeVisible: false },
      // 图表默认用 navigator.language 做本地化，浏览器是中文时英文模式下 X 轴
      // 日期标签仍是中文；改成跟界面语言走：中文 zh-CN，英文 en-US。
      localization: { locale: localeRef.current === "en" ? "en-US" : "zh-CN" },
    });
    const series = chart.addSeries(CandlestickSeries, {
      upColor: "#2fbf71",
      downColor: "#e5484d",
      wickUpColor: "#2fbf71",
      wickDownColor: "#e5484d",
      borderVisible: false,
    });
    chartRef.current = chart;
    seriesRef.current = series;
    const ro = new ResizeObserver(() => {
      chart.applyOptions({ width: el.clientWidth, height: 320 });
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
    };
  }, []);

  // 语言切换时更新已创建图表的本地化，X 轴日期标签跟着变（不重建图表、不重拉数据）。
  useEffect(() => {
    chartRef.current?.applyOptions({
      localization: { locale: locale === "en" ? "en-US" : "zh-CN" },
    });
  }, [locale]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const r = await fetch(`/api/klines?symbol=${symbol}&interval=1d&limit=90`);
        if (!r.ok) throw new Error("klines");
        const rows = (await r.json()) as Kline[];
        if (cancelled) return;
        const data = rows.map((k) => ({
          time: Math.floor(k[0] / 1000) as UTCTimestamp,
          open: Number(k[1]),
          high: Number(k[2]),
          low: Number(k[3]),
          close: Number(k[4]),
        }));
        seriesRef.current?.setData(data);
        chartRef.current?.timeScale().fitContent();
        setError("");
      } catch {
        if (!cancelled) setError(tRef.current("chart.error"));
      }
    }
    load();
    const t = setInterval(load, 5 * 60 * 1000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [symbol]);

  return (
    <div>
      <div style={{ display: "flex", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
        {SYMBOLS.map((s) => (
          <button
            key={s}
            type="button"
            className={`auth-tab${symbol === s ? " active" : ""}`}
            onClick={() => setSymbol(s)}
          >
            {s.replace("USDT", "")} / USDT
          </button>
        ))}
        <span className="muted" style={{ fontSize: 12, alignSelf: "center" }}>
          {t("chart.dailyNote")}
        </span>
      </div>
      {error ? <p className="loading">{error}</p> : null}
      <div ref={wrapRef} style={{ width: "100%", height: 320 }} />
    </div>
  );
}
