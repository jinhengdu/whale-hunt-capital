"use client";

import { useEffect, useState } from "react";
import { useMe } from "@/components/market-sections";

// 研究报告：Supabase reports 表。公开（public）对所有人可见；
// 仅登录可见（internal）仅内部研究账号可见；撰写/编辑仅限内部研究账号。
// 每篇可导出排版好的 HTML 文件下载（浏览器打印可另存为 PDF）。
const KINDS: { id: string; label: string }[] = [
  { id: "all", label: "全部" },
  { id: "daily", label: "日报" },
  { id: "weekly", label: "周报" },
  { id: "monthly", label: "月报" },
  { id: "fomc", label: "FOMC" },
  { id: "nfp", label: "非农" },
  { id: "metals", label: "贵金属" },
  { id: "case", label: "案例" },
  { id: "macro", label: "宏观" },
];

type Report = {
  id: string;
  kind: string;
  title: string;
  body: string;
  visibility: string;
  event_date: string | null;
  created_at: string;
  updated_at: string;
};

function exportHtml(r: Report) {
  const kindLabel = KINDS.find((k) => k.id === r.kind)?.label ?? r.kind;
  const html = `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><title>${escapeHtml(r.title)} - 猎鲸资本研究报告</title><style>body{font-family:"Noto Sans SC",sans-serif;max-width:760px;margin:40px auto;padding:0 20px;color:#111;line-height:1.9}h1{font-size:26px;border-bottom:2px solid #d6b46a;padding-bottom:12px}.meta{color:#666;font-size:13px;margin:12px 0 24px}pre{white-space:pre-wrap;font:inherit}.foot{margin-top:40px;border-top:1px solid #ddd;padding-top:12px;color:#888;font-size:12px}</style></head><body><h1>${escapeHtml(r.title)}</h1><div class="meta">猎鲸资本 WHALE HUNT CAPITAL · ${kindLabel} · ${r.event_date ?? r.created_at.slice(0, 10)} · 仅供信息与教育用途，不构成投资建议</div><pre>${escapeHtml(r.body)}</pre><div class="foot">猎鲸资本 · 捕捉概率，驾驭风险。</div></body></html>`;
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `WHC-${r.kind}-${r.event_date ?? r.created_at.slice(0, 10)}-${r.title}.html`;
  a.click();
  URL.revokeObjectURL(url);
}

function escapeHtml(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export default function ReportsPage() {
  const { me, isInternal } = useMe();
  const [items, setItems] = useState<Report[]>([]);
  const [kind, setKind] = useState("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState("");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [rkind, setRkind] = useState("daily");
  const [visibility, setVisibility] = useState("public");
  const [eventDate, setEventDate] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);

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

  const shown = kind === "all" ? items : items.filter((x) => x.kind === kind);
  const startEdit = (r: Report) => {
    setTitle(r.title);
    setBody(r.body);
    setRkind(r.kind);
    setVisibility(r.visibility);
    setEventDate(r.event_date ?? "");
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
    setEditingId(null);
    setMsg("");
  };
  const submit = async () => {
    if (!title.trim()) {
      setMsg("标题必填");
      return;
    }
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
      }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) {
      setMsg(d?.error ?? "保存失败");
      return;
    }
    setMsg("已保存");
    resetForm();
    load();
  };
  const remove = async (id: string) => {
    if (!confirm("确定删除这篇报告吗？")) return;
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
        <h1>研究报告</h1>
        <p>沉淀宏观研究、跨资产分析和量化策略报告。每篇可导出排版好的 HTML 文件下载，浏览器打印可另存为 PDF。</p>
      </div>

      {isInternal ? (
        <div className="card" style={{ marginBottom: 24 }}>
          <span className="tag">INTERNAL</span>
          <h3>{editingId ? "编辑报告" : "撰写报告"}</h3>
          <div className="grid grid-2">
            <div>
              <label className="label">分类</label>
              <select className="input" value={rkind} onChange={(e) => setRkind(e.target.value)}>
                {KINDS.filter((k) => k.id !== "all").map((k) => (
                  <option key={k.id} value={k.id}>{k.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">可见性</label>
              <select className="input" value={visibility} onChange={(e) => setVisibility(e.target.value)}>
                <option value="public">公开可见</option>
                <option value="internal">仅内部可见</option>
              </select>
            </div>
          </div>
          <label className="label">标题</label>
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} />
          <label className="label">关联事件日期（可选，如 FOMC / 非农当日）</label>
          <input className="input" type="date" value={eventDate} onChange={(e) => setEventDate(e.target.value)} />
          <label className="label">正文</label>
          <textarea
            className="input"
            style={{ minHeight: 220, resize: "vertical", fontFamily: "inherit", lineHeight: 1.8 }}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="支持纯文本段落，换行保留。"
          />
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
            <button type="button" className="btn" onClick={submit}>{editingId ? "保存修改" : "发布报告"}</button>
            {editingId ? <button type="button" className="btn secondary" onClick={resetForm}>取消编辑</button> : null}
            {msg ? <span className="muted" style={{ fontSize: 13 }}>{msg}</span> : null}
          </div>
        </div>
      ) : null}

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 18 }}>
        {KINDS.map((k) => (
          <button key={k.id} type="button" className={`auth-tab${kind === k.id ? " active" : ""}`} onClick={() => setKind(k.id)}>
            {k.label}
          </button>
        ))}
      </div>

      {loading ? (
        <p className="loading">正在加载报告…</p>
      ) : shown.length === 0 ? (
        <div className="notice">暂无报告。研究报告由内部研究账号撰写，发布后会在此展示。</div>
      ) : (
        shown.map((r) => (
          <div key={r.id} className="card" style={{ marginBottom: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
              <div>
                <span className="tag">{KINDS.find((k) => k.id === r.kind)?.label ?? r.kind}</span>
                {r.visibility === "internal" ? <span className="tag" style={{ marginLeft: 6 }}>仅内部可见</span> : null}
                <h3 style={{ fontSize: 19 }}>{r.title}</h3>
                <div className="muted" style={{ fontSize: 12 }}>
                  {r.event_date ? `事件日期 ${r.event_date} · ` : ""}发布于 {new Date(r.created_at).toLocaleString("zh-CN", { hour12: false })}
                </div>
              </div>
              <div style={{ display: "flex", gap: 8, alignItems: "flex-start", flexWrap: "wrap" }}>
                <button type="button" className="auth-tab" onClick={() => setOpenId(openId === r.id ? null : r.id)}>
                  {openId === r.id ? "收起" : "阅读"}
                </button>
                <button type="button" className="auth-tab" onClick={() => exportHtml(r)}>导出 HTML</button>
                {isInternal ? (
                  <>
                    <button type="button" className="auth-tab" onClick={() => startEdit(r)}>编辑</button>
                    <button type="button" className="auth-tab" onClick={() => remove(r.id)}>删除</button>
                  </>
                ) : null}
              </div>
            </div>
            {openId === r.id ? (
              <div style={{ marginTop: 14, whiteSpace: "pre-wrap", lineHeight: 1.9, fontSize: 14 }}>{r.body}</div>
            ) : null}
          </div>
        ))
      )}
      {!me ? <p className="muted" style={{ fontSize: 12 }}>公开报告可直接阅读；登录内部研究账号后可撰写与编辑。</p> : null}
    </div>
  );
}
