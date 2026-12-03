"use client";

import { useEffect, useState } from "react";
import { useLanguage } from "@/lib/i18n";

// 首页市场概览：黄金、白银、DXY、BTC、ETH、上证 + 近期事件卡片。
// 数据源：Yahoo（金银/DXY）· Binance（BTC/ETH）· 新浪（上证），页面打开后每 30 秒刷新。
type Quote = { price?: number | string; changePercent?: number | null };

export function HomeOverview() {
  const { t } = useLanguage();
  const [data, setData] = useState<{ gold?: Quote; silver?: Quote; dxy?: Quote; btc?: Quote; eth?: Quote; sse?: Quote }>({});
  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const [o, c, a] = await Promise.all([
          fetch("/api/overview").then((r) => r.json()).catch(() => ({})),
          fetch("/api/crypto").then((r) => r.json()).catch(() => ({})),
          fetch("/api/ashares").then((r) => r.json()).catch(() => ({})),
        ]);
        if (cancelled) return;
        const bySym = (sym: string) => (o?.items ?? []).find((x: { symbol: string }) => x.symbol === sym);
        setData({
          gold: bySym("XAU/USD"),
          silver: bySym("XAG/USD"),
          dxy: bySym("DXY"),
          btc: (c?.items ?? []).find((x: { symbol: string }) => x.symbol === "BTCUSDT"),
          eth: (c?.items ?? []).find((x: { symbol: string }) => x.symbol === "ETHUSDT"),
          sse: (a?.indices ?? []).find((x: { code: string }) => x.code === "sh000001"),
        });
      } catch {
        /* 保持空态 */
      }
    }
    load();
    const t = setInterval(load, 30 * 1000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, []);
  const pct = (v: number | null | undefined) =>
    v === null || v === undefined || !Number.isFinite(v)
      ? "—"
      : `${v >= 0 ? "+" : ""}${v.toFixed(2)}%`;
  const cards = [
    { label: `${t("home.gold")} XAU/USD`, value: data.gold?.price ? `$${Number(data.gold.price).toLocaleString()}` : "—", change: pct(data.gold?.changePercent) },
    { label: `${t("home.silver")} XAG/USD`, value: data.silver?.price ? `$${Number(data.silver.price).toFixed(2)}` : "—", change: pct(data.silver?.changePercent) },
    { label: `${t("home.dxy")} DXY`, value: data.dxy?.price ? Number(data.dxy.price).toFixed(2) : "—", change: pct(data.dxy?.changePercent) },
    { label: "BTC / USDT", value: data.btc?.price ? `$${Number(data.btc.price).toLocaleString()}` : "—", change: pct(data.btc?.changePercent) },
    { label: "ETH / USDT", value: data.eth?.price ? `$${Number(data.eth.price).toLocaleString()}` : "—", change: pct(data.eth?.changePercent) },
    { label: t("home.sse"), value: data.sse?.price ? Number(data.sse.price).toFixed(2) : "—", change: pct(data.sse?.changePercent) },
  ];
  return (
    <div>
      <div className="grid grid-3" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(150px,1fr))" }}>
        {cards.map((x) => (
          <div key={x.label} className="card">
            <div className="metric-label">{x.label}</div>
            <div className="metric-value" style={{ fontSize: 20 }}>{x.value}</div>
            <div className="market-change muted">{x.change}</div>
          </div>
        ))}
      </div>
      <p className="muted" style={{ fontSize: 11, marginTop: 10 }}>
        {t("home.overviewNote")}
      </p>
    </div>
  );
}

const EVENTS = [
  {
    date: "2026-12-04",
    title: "美国非农就业报告（11 月）",
    desc: "每月第一个周五公布。就业与薪资数据直接影响美联储加息预期与金价。",
  },
  {
    date: "2026-12-09",
    title: "美联储 FOMC 利率决议",
    desc: "12 月议息会议：公布利率决定、声明与点阵图，随后鲍威尔召开新闻发布会。",
  },
];

export function HomeEvents() {
  const { t } = useLanguage();
  return (
    <div className="grid grid-2">
      {EVENTS.map((e) => (
        <div key={e.date} className="card">
          <div className="eyebrow">{e.date}</div>
          <h3>{e.title}</h3>
          <p>{e.desc}</p>
          <p style={{ marginTop: 10 }}>
            <a href="/calendar" style={{ color: "#d6b46a", fontSize: 13 }}>{t("home.viewCalendarLink")}</a>
          </p>
        </div>
      ))}
    </div>
  );
}
