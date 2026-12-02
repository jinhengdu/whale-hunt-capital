"use client";

import { useEffect, useMemo, useState } from "react";

// 市场新闻：新浪财经滚动新闻 + 东方财富快讯，合并去重、时间倒序。
// 约每 3 分钟刷新；源不可达时显示诚实空态。
const CATS = ["全部", "A股", "全球股市", "宏观政策", "贵金属", "加密", "市场综合"] as const;

type Item = { title: string; url: string; time: string; source: string; category: string };

export default function NewsPage() {
  const [items, setItems] = useState<Item[]>([]);
  const [sources, setSources] = useState<string[]>([]);
  const [asOf, setAsOf] = useState("");
  const [error, setError] = useState("");
  const [cat, setCat] = useState<(typeof CATS)[number]>("全部");
  const [q, setQ] = useState("");
  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const r = await fetch("/api/news");
        const d = await r.json();
        if (cancelled) return;
        if (!r.ok) throw new Error("news");
        setItems(Array.isArray(d?.items) ? d.items : []);
        setSources(Array.isArray(d?.sources) ? d.sources : []);
        setAsOf(d?.asOf ?? "");
        setError("");
      } catch {
        if (!cancelled) setError("新闻源暂不可达，请稍后刷新重试");
      }
    }
    load();
    const t = setInterval(load, 3 * 60 * 1000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, []);
  const filtered = useMemo(() => {
    const needle = q.trim();
    return items.filter(
      (x) =>
        (cat === "全部" || x.category === cat) &&
        (!needle || x.title.includes(needle)),
    );
  }, [items, cat, q]);
  return (
    <div className="container">
      <div className="page-head">
        <div className="eyebrow">WHC MARKET NEWS</div>
        <h1>市场新闻</h1>
        <p>
          新浪财经滚动新闻与东方财富快讯合并去重、按时间倒序。约每 3 分钟刷新。
          {sources.length > 0 ? `当前来源：${sources.join("、")}。` : ""}
          {asOf ? `更新于 ${new Date(asOf).toLocaleString("zh-CN", { hour12: false })}。` : ""}
        </p>
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
        {CATS.map((c) => (
          <button
            key={c}
            type="button"
            className={`auth-tab${cat === c ? " active" : ""}`}
            onClick={() => setCat(c)}
          >
            {c}
          </button>
        ))}
      </div>
      <input
        className="input"
        style={{ maxWidth: 320 }}
        placeholder="关键词搜索，如 美联储 / 黄金"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      {error && items.length === 0 ? (
        <div className="notice">{error}</div>
      ) : (
        <div className="section" style={{ paddingTop: 8 }}>
          {filtered.map((x) => (
            <div key={`${x.url}-${x.time}`} style={{ padding: "14px 0", borderBottom: "1px solid var(--line)" }}>
              <a href={x.url} target="_blank" rel="noreferrer" style={{ fontSize: 15, lineHeight: 1.6 }}>
                {x.title}
              </a>
              <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>
                {new Date(x.time).toLocaleString("zh-CN", { hour12: false })} · {x.source} · {x.category} ·{" "}
                <a href={x.url} target="_blank" rel="noreferrer" style={{ color: "#d6b46a" }}>
                  原文链接 →
                </a>
              </div>
            </div>
          ))}
          {filtered.length === 0 ? <p className="loading">暂无匹配新闻</p> : null}
        </div>
      )}
    </div>
  );
}
