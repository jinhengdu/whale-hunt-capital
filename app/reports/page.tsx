"use client";

import { useEffect, useState } from "react";
import { useMe } from "@/components/market-sections";
import { useLanguage, type DictKey } from "@/lib/i18n";
import { exportReportHtml } from "@/lib/report-export";
import ReportShareButtons from "@/components/report-share";

// 研究报告：Supabase reports 表。公开（public）对所有人可见；
// 仅登录可见（internal）仅内部研究账号可见；撰写/编辑仅限内部研究账号。
// 每篇可导出排版好的 HTML 文件下载（浏览器打印可另存为 PDF），也可复制链接分享。
// 2026-12-03 v2.4.2：新增来源引用 / 适用资产 / 研究期限；删除改为软删除；
// 每次修改留档版本快照与审计记录（内部账号可在展开视图查看修改历史）。
const KINDS: { id: string; key: DictKey }[] = [
  { id: "all", key: "reports.kindAll" },
  { id: "daily", key: "reports.kindDaily" },
  { id: "weekly", key: "reports.kindWeekly" },
  { id: "monthly", key: "reports.kindMonthly" },
  { id: "fomc", key: "reports.kindFomc" },
  { id: "nfp", key: "reports.kindNfp" },
  { id: "metals", key: "reports.kindMetals" },
  { id: "case", key: "reports.kindCase" },
  { id: "macro", key: "reports.kindMacro" },
];

type Source = { title: string; url: string };

type Report = {
  id: string;
  kind: string;
  title: string;
  body: string;
  visibility: string;
  event_date: string | null;
  created_at: string;
  updated_at: string;
  sources: Source[];
  applicable_assets: string[];
  research_period: string | null;
};

type Version = {
  id: string;
  version_no: number;
  title: string;
  body: string;
  change_note: string | null;
  changed_at: string;
};

// 表单里的来源：每行一条，格式「标题|链接」。
function parseSourcesText(text: string): Source[] | null {
  const out: Source[] = [];
  for (const line of text.split("\n")) {
    const s = line.trim();
    if (!s) continue;
    const i = s.indexOf("|");
    if (i <= 0) return null;
    const title = s.slice(0, i).trim();
    const url = s.slice(i + 1).trim();
    if (!title || !/^https?:\/\/\S+$/.test(url)) return null;
    out.push({ title, url });
  }
  return out;
}

function sourcesToText(sources: Source[]): string {
  return (Array.isArray(sources) ? sources : []).map((s) => `${s.title}|${s.url}`).join("\n");
}

export default function ReportsPage() {
  const { t, locale } = useLanguage();
  const timeLocale = locale === "zh" ? "zh-CN" : "en-US";
  const { me, isInternal } = useMe();
  const [items, setItems] = useState<Report[]>([]);
  const [kind, setKind] = useState("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState("");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [rkind, setRkind] = useState("daily");
  const [visibility, setVisibility] = useState("public");
  const [eventDate, setEventDate] = useState("");
  const [sourcesText, setSourcesText] = useState("");
  const [assetsText, setAssetsText] = useState("");
  const [periodText, setPeriodText] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [versions, setVersions] = useState<Version[]>([]);
  const [versionsLoading, setVersionsLoading] = useState(false);

  const load = async () => {
    try {
      const r = await fetch("/api/reports");
      const d = await r.json();
      setItems(Array.isArray(d?.items) ? d.items : []);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    load();
  }, []);

  const kindLabel = (id: string) => {
    const k = KINDS.find((x) => x.id === id);
    return k ? t(k.key) : id;
  };
  const shown = kind === "all" ? items : items.filter((x) => x.kind === kind);
  const toggleOpen = async (r: Report) => {
    const next = openId === r.id ? null : r.id;
    setOpenId(next);
    setVersions([]);
    if (next && isInternal) {
      setVersionsLoading(true);
      try {
        const res = await fetch(`/api/reports?id=${encodeURIComponent(r.id)}&versions=1`);
        const d = await res.json();
        setVersions(Array.isArray(d?.items) ? d.items : []);
      } catch {
        setVersions([]);
      } finally {
        setVersionsLoading(false);
      }
    }
  };
  const startEdit = (r: Report) => {
    setTitle(r.title);
    setBody(r.body);
    setRkind(r.kind);
    setVisibility(r.visibility);
    setEventDate(r.event_date ?? "");
    setSourcesText(sourcesToText(r.sources));
    setAssetsText((Array.isArray(r.applicable_assets) ? r.applicable_assets : []).join(", "));
    setPeriodText(r.research_period ?? "");
    setEditingId(r.id);
    setMsg("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const resetForm = () => {
    setTitle("");
    setBody("");
    setRkind("daily");
    setVisibility("public");
    setEventDate("");
    setSourcesText("");
    setAssetsText("");
    setPeriodText("");
    setEditingId(null);
    setMsg("");
  };
  const submit = async () => {
    if (!title.trim()) {
      setMsg(t("reports.titleRequired"));
      return;
    }
    const sources = parseSourcesText(sourcesText);
    if (sources === null) {
      setMsg(t("reports.sourcesInvalid"));
      return;
    }
    const applicable_assets = assetsText
      .split(/[,，、]/)
      .map((x) => x.trim())
      .filter(Boolean);
    const r = await fetch("/api/reports", {
      method: editingId ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...(editingId ? { id: editingId } : {}),
        kind: rkind,
        title: title.trim(),
        body,
        visibility,
        event_date: eventDate || null,
        sources,
        applicable_assets,
        research_period: periodText.trim() || null,
      }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) {
      setMsg(d?.error ?? t("reports.saveFail"));
      return;
    }
    setMsg(t("reports.saved"));
    resetForm();
    load();
  };
  const remove = async (id: string) => {
    // 两步确认（不用浏览器原生 confirm 框）：第一次点击按钮变「确认删除？」，再点才删。
    if (confirmDeleteId !== id) {
      setConfirmDeleteId(id);
      return;
    }
    setConfirmDeleteId(null);
    await fetch("/api/reports", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    load();
  };

  return (
    <div className="container">
      <div className="page-head">
        <div className="eyebrow">RESEARCH REPORTS</div>
        <h1>{t("reports.title")}</h1>
        <p>{t("reports.intro")}</p>
      </div>

      {isInternal ? (
        <div className="card" style={{ marginBottom: 24 }}>
          <span className="tag">INTERNAL</span>
          <h3>{editingId ? t("reports.edit") : t("reports.write")}</h3>
          <div className="grid grid-2">
            <div>
              <label className="label">{t("reports.category")}</label>
              <select className="input" value={rkind} onChange={(e) => setRkind(e.target.value)}>
                {KINDS.filter((k) => k.id !== "all").map((k) => (
                  <option key={k.id} value={k.id}>{t(k.key)}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">{t("reports.visibility")}</label>
              <select className="input" value={visibility} onChange={(e) => setVisibility(e.target.value)}>
                <option value="public">{t("reports.public")}</option>
                <option value="internal">{t("reports.internal")}</option>
              </select>
            </div>
          </div>
          <label className="label">{t("reports.titleLabel")}</label>
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} />
          <label className="label">{t("reports.eventDate")}</label>
          <input className="input" type="date" value={eventDate} onChange={(e) => setEventDate(e.target.value)} />
          <label className="label">{t("reports.assets")}</label>
          <input
            className="input"
            value={assetsText}
            onChange={(e) => setAssetsText(e.target.value)}
            placeholder={t("reports.assetsPh")}
          />
          <label className="label">{t("reports.period")}</label>
          <input
            className="input"
            value={periodText}
            onChange={(e) => setPeriodText(e.target.value)}
            placeholder={t("reports.periodPh")}
          />
          <label className="label">{t("reports.sources")}</label>
          <textarea
            className="input"
            style={{ minHeight: 80, resize: "vertical", fontFamily: "inherit", lineHeight: 1.8 }}
            value={sourcesText}
            onChange={(e) => setSourcesText(e.target.value)}
            placeholder={t("reports.sourcesPh")}
          />
          <label className="label">{t("reports.bodyLabel")}</label>
          <textarea
            className="input"
            style={{ minHeight: 220, resize: "vertical", fontFamily: "inherit", lineHeight: 1.8 }}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder={t("reports.bodyPh")}
          />
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
            <button type="button" className="btn" onClick={submit}>{editingId ? t("reports.save") : t("reports.publish")}</button>
            {editingId ? <button type="button" className="btn secondary" onClick={resetForm}>{t("reports.cancel")}</button> : null}
            {msg ? <span className="muted" style={{ fontSize: 13 }}>{msg}</span> : null}
          </div>
        </div>
      ) : null}

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 18 }}>
        {KINDS.map((k) => (
          <button key={k.id} type="button" className={`auth-tab${kind === k.id ? " active" : ""}`} onClick={() => setKind(k.id)}>
            {t(k.key)}
          </button>
        ))}
      </div>

      {loading ? (
        <p className="loading">{t("reports.loading")}</p>
      ) : shown.length === 0 ? (
        <div className="notice">{t("reports.none")}</div>
      ) : (
        shown.map((r) => (
          <div key={r.id} className="card" style={{ marginBottom: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
              <div>
                <span className="tag">{kindLabel(r.kind)}</span>
                {r.visibility === "internal" ? <span className="tag" style={{ marginLeft: 6 }}>{t("reports.internalOnly")}</span> : null}
                <h3 style={{ fontSize: 19 }}>{r.title}</h3>
                <div className="muted" style={{ fontSize: 12 }}>
                  {r.event_date ? `${t("reports.eventDateLabel")} ${r.event_date} · ` : ""}{t("reports.publishedAt")} {new Date(r.created_at).toLocaleString(timeLocale, { hour12: false })}
                </div>
                {Array.isArray(r.applicable_assets) && r.applicable_assets.length > 0 ? (
                  <div style={{ fontSize: 12, marginTop: 6 }}>
                    {r.applicable_assets.map((a) => (
                      <span key={a} className="tag" style={{ marginRight: 6 }}>
                        {a}
                      </span>
                    ))}
                  </div>
                ) : null}
                {r.research_period ? (
                  <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
                    {t("reports.period")}：{r.research_period}
                  </div>
                ) : null}
              </div>
              <div style={{ display: "flex", gap: 8, alignItems: "flex-start", flexWrap: "wrap" }}>
                <button type="button" className="auth-tab" onClick={() => toggleOpen(r)}>
                  {openId === r.id ? t("reports.collapse") : t("reports.read")}
                </button>
                <ReportShareButtons
                  id={r.id}
                  title={r.title}
                  copiedText={t("reports.copied")}
                  copyFailText={t("reports.copyFail")}
                  copyLabel={t("reports.copyLink")}
                  xLabel={t("reports.shareX")}
                  weiboLabel={t("reports.shareWeibo")}
                />
                <button type="button" className="auth-tab" onClick={() => exportReportHtml(r, kindLabel(r.kind))}>{t("reports.export")}</button>
                {isInternal ? (
                  <>
                    <button type="button" className="auth-tab" onClick={() => startEdit(r)}>{t("reports.editBtn")}</button>
                    <button type="button" className="auth-tab" style={confirmDeleteId === r.id ? { borderColor: "var(--red)", color: "var(--red)" } : undefined} onClick={() => remove(r.id)}>{confirmDeleteId === r.id ? t("reports.confirmDeleteBtn") : t("reports.deleteBtn")}</button>
                  </>
                ) : null}
              </div>
            </div>
            {openId === r.id ? (
              <div style={{ marginTop: 14 }}>
                <div style={{ whiteSpace: "pre-wrap", lineHeight: 1.9, fontSize: 14 }}>{r.body}</div>
                <div style={{ marginTop: 18 }}>
                  <h4 style={{ fontSize: 15, margin: "0 0 8px" }}>{t("reports.sources")}</h4>
                  {Array.isArray(r.sources) && r.sources.length > 0 ? (
                    <ol style={{ fontSize: 14, lineHeight: 2, margin: 0 }}>
                      {r.sources.map((s) => (
                        <li key={s.url}>
                          <a href={s.url} target="_blank" rel="noopener noreferrer">
                            {s.title}
                          </a>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p className="muted" style={{ fontSize: 13 }}>
                      {t("reports.noSources")}
                    </p>
                  )}
                </div>
                {isInternal ? (
                  <div style={{ marginTop: 18 }}>
                    <h4 style={{ fontSize: 15, margin: "0 0 8px" }}>{t("reports.history")}</h4>
                    {versionsLoading ? (
                      <p className="muted" style={{ fontSize: 13 }}>
                        {t("reports.loading")}
                      </p>
                    ) : versions.length === 0 ? (
                      <p className="muted" style={{ fontSize: 13 }}>
                        {t("reports.noHistory")}
                      </p>
                    ) : (
                      <ol style={{ fontSize: 13, lineHeight: 1.9, margin: 0 }}>
                        {versions.map((v) => (
                          <li key={v.id}>
                            {t("reports.version")} {v.version_no} · {new Date(v.changed_at).toLocaleString(timeLocale, { hour12: false })}
                            {v.change_note ? ` · ${v.change_note}` : ""}
                          </li>
                        ))}
                      </ol>
                    )}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        ))
      )}
      {!me ? <p className="muted" style={{ fontSize: 12 }}>{t("reports.publicNote")}</p> : null}
    </div>
  );
}
