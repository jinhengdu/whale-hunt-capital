"use client";

import { useEffect, useState } from "react";
import { useLanguage, type DictKey } from "@/lib/i18n";
import { fmtMarketTime, StatusTag } from "@/components/market-status";
import type { MarketStatus } from "@/lib/market/normalize";

// 首页市场概览：黄金、白银、DXY、BTC、ETH、上证 + 近期事件卡片。
// 数据源：Yahoo（金银/DXY）· Binance（BTC/ETH）· 雅虎（上证，A 股主源），页面打开后每 60 秒刷新。
// 每张卡显示数据状态（实时/延迟/过期/异常）与行情时间，过期数据醒目标记，不冒充实时。
type Quote = {
  price?: number | string | null;
  changePercent?: number | null;
  marketTime?: string | null;
  status?: MarketStatus;
};

export function HomeOverview() {
  const { t, locale } = useLanguage();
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
    const t = setInterval(load, 60 * 1000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, []);
  const pct = (v: number | null | undefined) =>
    v === null || v === undefined || !Number.isFinite(v)
      ? "—"
      : `${v >= 0 ? "+" : ""}${v.toFixed(2)}%`;
  // 涨跌口径：BTC/ETH 来自 /api/crypto，是 24h 滚动涨跌；金银/DXY/上证是当日 vs 昨收，标“当日”。
  const cards: { label: string; value: string; change: string; status?: MarketStatus; marketTime?: string | null; basis: DictKey }[] = [
    { label: `${t("home.gold")} XAU/USD`, value: data.gold?.price ? `$${Number(data.gold.price).toLocaleString()}` : "—", change: pct(data.gold?.changePercent), status: data.gold?.status, marketTime: data.gold?.marketTime, basis: "market.changeToday" },
    { label: `${t("home.silver")} XAG/USD`, value: data.silver?.price ? `$${Number(data.silver.price).toFixed(2)}` : "—", change: pct(data.silver?.changePercent), status: data.silver?.status, marketTime: data.silver?.marketTime, basis: "market.changeToday" },
    { label: `${t("home.dxy")} DXY`, value: data.dxy?.price ? Number(data.dxy.price).toFixed(2) : "—", change: pct(data.dxy?.changePercent), status: data.dxy?.status, marketTime: data.dxy?.marketTime, basis: "market.changeToday" },
    { label: "BTC / USDT", value: data.btc?.price ? `$${Number(data.btc.price).toLocaleString()}` : "—", change: pct(data.btc?.changePercent), status: data.btc?.status, marketTime: data.btc?.marketTime, basis: "market.change24h" },
    { label: "ETH / USDT", value: data.eth?.price ? `$${Number(data.eth.price).toLocaleString()}` : "—", change: pct(data.eth?.changePercent), status: data.eth?.status, marketTime: data.eth?.marketTime, basis: "market.change24h" },
    { label: t("home.sse"), value: data.sse?.price ? Number(data.sse.price).toFixed(2) : "—", change: pct(data.sse?.changePercent), status: data.sse?.status, marketTime: data.sse?.marketTime, basis: "market.changeToday" },
  ];
  const anyStale = cards.some((x) => x.status === "STALE" || x.status === "ERROR");
  return (
    <div>
      <div className="grid grid-3" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(150px,1fr))" }}>
        {cards.map((x) => (
          <div key={x.label} className="card">
            <div className="metric-label" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
              <span>{x.label}</span>
              {x.status ? <StatusTag status={x.status} /> : null}
            </div>
            <div className="metric-value" style={{ fontSize: 20 }}>{x.value}</div>
            <div className="market-change muted">{x.change} <span style={{ fontSize: 11 }}>· {t(x.basis)}</span></div>
            <div className="muted" style={{ fontSize: 11, marginTop: 4 }}>
              {t("market.marketTime")} {fmtMarketTime(x.marketTime, locale)}
            </div>
          </div>
        ))}
      </div>
      {anyStale ? (
        <p style={{ fontSize: 12, marginTop: 10, color: "#e5484d" }}>{t("market.staleNote")}</p>
      ) : null}
      <p className="muted" style={{ fontSize: 11, marginTop: 10 }}>
        {t("home.overviewNote")}
      </p>
    </div>
  );
}

const EVENTS: { date: string; titleKey: DictKey; descKey: DictKey }[] = [
  {
    date: "2026-12-23",
    titleKey: "home.event1.title",
    descKey: "home.event1.desc",
  },
  {
    date: "2027-01-27",
    titleKey: "home.event2.title",
    descKey: "home.event2.desc",
  },
];

export function HomeEvents() {
  const { t } = useLanguage();
  return (
    <div className="grid grid-2">
      {EVENTS.map((e) => (
        <div key={e.date} className="card">
          <div className="eyebrow">{e.date}</div>
          <h3>{t(e.titleKey)}</h3>
          <p>{t(e.descKey)}</p>
          <p style={{ marginTop: 10 }}>
            <a href="/calendar" style={{ color: "#d6b46a", fontSize: 13 }}>{t("home.viewCalendarLink")}</a>
          </p>
        </div>
      ))}
    </div>
  );
}
