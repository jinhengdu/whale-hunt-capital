"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useLanguage, type DictKey } from "@/lib/i18n";

// 市场新闻：东方财富快讯 + CNBC / BBC / MarketWatch 全球 RSS + NewsAPI，合并去重、时间倒序。
// 约每 3 分钟刷新；源不可达时显示诚实空态。
const CATS: { id: string; key: DictKey }[] = [
  { id: "全部", key: "news.catAll" },
  { id: "A股", key: "news.catA" },
  { id: "全球股市", key: "news.catGlobal" },
  { id: "宏观政策", key: "news.catMacro" },
  { id: "贵金属", key: "news.catMetals" },
  { id: "加密", key: "news.catCrypto" },
  { id: "市场综合", key: "news.catGeneral" },
];

type Item = { title: string; url: string; time: string; fetchedAt: string; source: string; category: string };

export default function NewsPage() {
  const { t, locale } = useLanguage();
  const tRef = useRef(t);
  tRef.current = t;
  const [items, setItems] = useState<Item[]>([]);
  const [sources, setSources] = useState<string[]>([]);
  const [degraded, setDegraded] = useState<string[]>([]);
  const [asOf, setAsOf] = useState("");
  const [error, setError] = useState("");
  const [cat, setCat] = useState("全部");
  const [q, setQ] = useState("");
  const timeLocale = locale === "zh" ? "zh-CN" : "en-US";
  // 时间带时区缩写（如 GMT+8），发布时间与抓取时间都标清楚。
  const fmtTime = (iso: string) =>
    new Date(iso).toLocaleString(timeLocale, { hour12: false, timeZoneName: "short" });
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
        setDegraded(Array.isArray(d?.degraded) ? d.degraded : []);
        setAsOf(d?.asOf ?? "");
        setError("");
      } catch {
        if (!cancelled) setError(tRef.current("news.error"));
      }
    }
    load();
    const timer = setInterval(load, 3 * 60 * 1000);
    return () => {
      cancelled = true;
      clearInterval(timer);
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
        <h1>{t("news.title")}</h1>
        <p>
          {t("news.intro")}
          {sources.length > 0 ? `${t("news.sources")}${sources.join(locale === "zh" ? "、" : ", ")}${locale === "zh" ? "。" : "."}` : ""}
          {degraded.length > 0 ? `${t("news.partial")}${degraded.join(locale === "zh" ? "、" : ", ")}${locale === "zh" ? "。" : "."}` : ""}
          {asOf ? `${t("news.updatedAt")} ${fmtTime(asOf)}${locale === "zh" ? "。" : "."}` : ""}
        </p>
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
        {CATS.map((c) => (
          <button
            key={c.id}
            type="button"
            className={`auth-tab${cat === c.id ? " active" : ""}`}
            onClick={() => setCat(c.id)}
          >
            {t(c.key)}
          </button>
        ))}
      </div>
      <input
        className="input"
        style={{ maxWidth: 320 }}
        placeholder={t("news.searchPh")}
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
                {fmtTime(x.time)} · {x.source} · {x.category} · {t("news.fetchedAt")} {x.fetchedAt ? fmtTime(x.fetchedAt) : "—"} ·{" "}
                <a href={x.url} target="_blank" rel="noreferrer" style={{ color: "#d6b46a" }}>
                  {t("news.original")}
                </a>
              </div>
            </div>
          ))}
          {filtered.length === 0 ? <p className="loading">{t("news.noMatch")}</p> : null}
        </div>
      )}
    </div>
  );
}
