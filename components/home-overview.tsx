"use client";

import { useEffect, useState } from "react";

// 首页市场概览：黄金、白银、DXY、BTC、ETH、上证 + 近期事件卡片。
// 数据源：Yahoo（金银/DXY）· Binance（BTC/ETH）· 新浪（上证），页面打开后每 30 秒刷新。
export function HomeOverview() {
  const [cards, setCards] = useState<{ label: string; value: string; change: string }[]>([]);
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
        const gold = bySym("XAU/USD");
        const silver = bySym("XAG/USD");
        const dxy = bySym("DXY");
        const btc = (c?.items ?? []).find((x: { symbol: string }) => x.symbol === "BTCUSDT");
        const eth = (c?.items ?? []).find((x: { symbol: string }) => x.symbol === "ETHUSDT");
        const sse = (a?.indices ?? []).find((x: { code: string }) => x.code === "sh000001");
        const pct = (v: number | null | undefined) =>
          v === null || v === undefined || !Number.isFinite(v)
            ? "—"
            : `${v >= 0 ? "+" : ""}${v.toFixed(2)}%`;
        setCards([
          { label: "黄金 XAU/USD", value: gold?.price ? `$${Number(gold.price).toLocaleString()}` : "—", change: pct(gold?.changePercent) },
          { label: "白银 XAG/USD", value: silver?.price ? `$${Number(silver.price).toFixed(2)}` : "—", change: pct(silver?.changePercent) },
          { label: "美元指数 DXY", value: dxy?.price ? Number(dxy.price).toFixed(2) : "—", change: pct(dxy?.changePercent) },
          { label: "BTC / USDT", value: btc ? `$${Number(btc.price).toLocaleString()}` : "—", change: pct(btc?.changePercent) },
          { label: "ETH / USDT", value: eth ? `$${Number(eth.price).toLocaleString()}` : "—", change: pct(eth?.changePercent) },
          { label: "上证指数", value: sse ? Number(sse.price).toFixed(2) : "—", change: pct(sse?.changePercent) },
        ]);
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
        盘中报价 · Yahoo / Binance / 新浪公开报价 · 每 30 秒刷新 · 快速轮询，可能延迟数秒至数分钟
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
  return (
    <div className="grid grid-2">
      {EVENTS.map((e) => (
        <div key={e.date} className="card">
          <div className="eyebrow">{e.date}</div>
          <h3>{e.title}</h3>
          <p>{e.desc}</p>
          <p style={{ marginTop: 10 }}>
            <a href="/calendar" style={{ color: "#d6b46a", fontSize: 13 }}>查看经济日历 →</a>
          </p>
        </div>
      ))}
    </div>
  );
}
