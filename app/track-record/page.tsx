"use client";

import { useEffect, useMemo, useState } from "react";
import { useMe } from "@/components/market-sections";

// 观点验证 Track Record：原始预测一旦发布不可修改，只能追加修正记录。
// 发布观点、追加修正、判定结果仅限内部研究账号。
// 自动统计：准确率、Brier Score、不同概率区间命中率。
type Prediction = {
  id: string;
  subject: string;
  judgment: string;
  horizon: string;
  target_range: string;
  invalidation: string;
  probability: number;
  result: string;
  outcome: string;
  created_at: string;
};

type Correction = { id: string; prediction_id: string; note: string; created_at: string };

const BUCKETS = [
  { label: "0–20%", min: 0, max: 20 },
  { label: "20–40%", min: 20, max: 40 },
  { label: "40–60%", min: 40, max: 60 },
  { label: "60–80%", min: 60, max: 80 },
  { label: "80–100%", min: 80, max: 101 },
];

export default function TrackRecordPage() {
  const { isInternal } = useMe();
  const [items, setItems] = useState<Prediction[]>([]);
  const [corrections, setCorrections] = useState<Correction[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState("");
  const [subject, setSubject] = useState("");
  const [judgment, setJudgment] = useState("");
  const [horizon, setHorizon] = useState("");
  const [targetRange, setTargetRange] = useState("");
  const [invalidation, setInvalidation] = useState("");
  const [probability, setProbability] = useState("60");
  const [noteById, setNoteById] = useState<Record<string, string>>({});

  const load = async () => {
    try {
      const r = await fetch("/api/predictions");
      const d = await r.json();
      setItems(Array.isArray(d?.items) ? d.items : []);
      setCorrections(Array.isArray(d?.corrections) ? d.corrections : []);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    load();
  }, []);

  const stats = useMemo(() => {
    const resolved = items.filter((x) => x.outcome === "correct" || x.outcome === "wrong");
    const correct = resolved.filter((x) => x.outcome === "correct").length;
    const accuracy = resolved.length > 0 ? (correct / resolved.length) * 100 : null;
    const brier =
      resolved.length > 0
        ? resolved.reduce((s, x) => {
            const p = x.probability / 100;
            const o = x.outcome === "correct" ? 1 : 0;
            return s + (p - o) * (p - o);
          }, 0) / resolved.length
        : null;
    const buckets = BUCKETS.map((b) => {
      const inBucket = resolved.filter((x) => x.probability >= b.min && x.probability < b.max);
      const hit = inBucket.filter((x) => x.outcome === "correct").length;
      return {
        label: b.label,
        n: inBucket.length,
        rate: inBucket.length > 0 ? (hit / inBucket.length) * 100 : null,
      };
    });
    return { total: items.length, resolved: resolved.length, correct, accuracy, brier, buckets };
  }, [items]);

  const publish = async () => {
    if (!subject.trim() || !judgment.trim()) {
      setMsg("主题与判断必填");
      return;
    }
    const p = Number(probability);
    if (!Number.isFinite(p) || p < 0 || p > 100) {
      setMsg("概率须在 0–100 之间");
      return;
    }
    const r = await fetch("/api/predictions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ subject: subject.trim(), judgment: judgment.trim(), horizon, target_range: targetRange, invalidation, probability: p }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) {
      setMsg(d?.error ?? "发布失败");
      return;
    }
    setMsg("观点已发布（发布后不可修改，只能追加修正）");
    setSubject("");
    setJudgment("");
    setHorizon("");
    setTargetRange("");
    setInvalidation("");
    setProbability("60");
    load();
  };

  const resolve = async (id: string, outcome: string) => {
    await fetch("/api/predictions/resolve", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, outcome }),
    });
    load();
  };

  const addCorrection = async (id: string) => {
    const note = (noteById[id] ?? "").trim();
    if (!note) return;
    const r = await fetch("/api/predictions/corrections", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prediction_id: id, note }),
    });
    if (r.ok) {
      setNoteById((prev) => ({ ...prev, [id]: "" }));
      load();
    }
  };

  return (
    <div className="container">
      <div className="page-head">
        <div className="eyebrow">FORECAST TRACK RECORD</div>
        <h1>观点验证</h1>
        <p>
          保留原始预测、时间戳、概率和失效条件，持续检验判断质量。
          原始预测一旦发布不可修改，只能追加修正记录；判定结果后自动计入统计。
        </p>
      </div>

      <div className="grid grid-4" style={{ marginBottom: 20 }}>
        <div className="card"><div className="metric-label">发布观点总数</div><div className="metric-value">{stats.total}</div></div>
        <div className="card"><div className="metric-label">已判定</div><div className="metric-value">{stats.resolved}</div></div>
        <div className="card">
          <div className="metric-label">准确率（已判定）</div>
          <div className="metric-value">{stats.accuracy !== null ? `${stats.accuracy.toFixed(1)}%` : "—"}</div>
          <div className="muted" style={{ fontSize: 12 }}>{stats.correct} 对 / {stats.resolved} 已判定</div>
        </div>
        <div className="card">
          <div className="metric-label">Brier Score（越低越好）</div>
          <div className="metric-value">{stats.brier !== null ? stats.brier.toFixed(3) : "—"}</div>
          <div className="muted" style={{ fontSize: 12 }}>0 为完美，1 为最差；0.25 约等于随机猜测</div>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 24 }}>
        <div className="metric-label">不同概率区间命中率（已判定）</div>
        <div style={{ overflowX: "auto", marginTop: 10 }}>
          <table className="table">
            <thead><tr><th>预测概率区间</th><th>已判定数量</th><th>命中率</th><th>校准说明</th></tr></thead>
            <tbody>
              {stats.buckets.map((b) => (
                <tr key={b.label}>
                  <td>{b.label}</td>
                  <td>{b.n}</td>
                  <td>{b.rate !== null ? `${b.rate.toFixed(1)}%` : "—"}</td>
                  <td className="muted">
                    {b.n === 0 ? "暂无已判定观点" : `该区间预测的平均概率约 ${b.label}，命中率应接近该区间才算校准良好`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {isInternal ? (
        <div className="card" style={{ marginBottom: 24 }}>
          <span className="tag">INTERNAL</span>
          <h3>发布观点</h3>
          <label className="label">主题</label>
          <input className="input" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="例：12 月 FOMC 加息 25bp" />
          <label className="label">判断</label>
          <textarea className="input" style={{ minHeight: 64, resize: "vertical", fontFamily: "inherit", lineHeight: 1.7 }} value={judgment} onChange={(e) => setJudgment(e.target.value)} placeholder="写明具体判断与理由" />
          <div className="grid grid-2">
            <div>
              <label className="label">时间范围</label>
              <input className="input" value={horizon} onChange={(e) => setHorizon(e.target.value)} placeholder="例：2026-12-09 前" />
            </div>
            <div>
              <label className="label">目标区间</label>
              <input className="input" value={targetRange} onChange={(e) => setTargetRange(e.target.value)} placeholder="例：金价 3600–3700" />
            </div>
          </div>
          <label className="label">失效条件</label>
          <input className="input" value={invalidation} onChange={(e) => setInvalidation(e.target.value)} placeholder="什么情况下这个判断作废" />
          <label className="label">主观概率（0–100）</label>
          <input className="input" value={probability} onChange={(e) => setProbability(e.target.value)} inputMode="decimal" />
          <button type="button" className="btn" onClick={publish}>发布观点</button>
          {msg ? <span className="muted" style={{ fontSize: 13, marginLeft: 10 }}>{msg}</span> : null}
        </div>
      ) : null}

      {loading ? (
        <p className="loading">正在加载观点…</p>
      ) : items.length === 0 ? (
        <div className="notice">暂无观点。观点由内部研究账号发布，发布后会在此展示并接受验证。</div>
      ) : (
        items.map((x) => {
          const corr = corrections.filter((c) => c.prediction_id === x.id);
          const outcomeLabel = x.outcome === "correct" ? "✓ 正确" : x.outcome === "wrong" ? "✗ 错误" : "未决";
          return (
            <div key={x.id} className="card" style={{ marginBottom: 16 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                <div>
                  <span className="tag">{outcomeLabel}</span>
                  <span className="tag" style={{ marginLeft: 6 }}>概率 {x.probability}%</span>
                  <h3 style={{ fontSize: 19 }}>{x.subject}</h3>
                  <div className="muted" style={{ fontSize: 12 }}>
                    发布于 {new Date(x.created_at).toLocaleString("zh-CN", { hour12: false })}
                    {x.horizon ? ` · 时间范围：${x.horizon}` : ""}
                  </div>
                </div>
              </div>
              <p style={{ marginTop: 10 }}>{x.judgment}</p>
              <div className="muted" style={{ fontSize: 13, lineHeight: 1.8 }}>
                {x.target_range ? <div>目标区间：{x.target_range}</div> : null}
                {x.invalidation ? <div>失效条件：{x.invalidation}</div> : null}
              </div>
              {corr.length > 0 ? (
                <div style={{ marginTop: 12, borderTop: "1px solid var(--line)", paddingTop: 10 }}>
                  <div className="label">修正记录（只增不改）</div>
                  {corr.map((c) => (
                    <div key={c.id} style={{ fontSize: 13, lineHeight: 1.8, marginTop: 6 }}>
                      <span className="muted">{new Date(c.created_at).toLocaleString("zh-CN", { hour12: false })} · </span>
                      {c.note}
                    </div>
                  ))}
                </div>
              ) : null}
              {isInternal ? (
                <div style={{ marginTop: 14, display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                  <button type="button" className="auth-tab" onClick={() => resolve(x.id, "correct")}>判定正确</button>
                  <button type="button" className="auth-tab" onClick={() => resolve(x.id, "wrong")}>判定错误</button>
                  <button type="button" className="auth-tab" onClick={() => resolve(x.id, "pending")}>改回未决</button>
                  <input
                    className="input"
                    style={{ maxWidth: 320, margin: 0 }}
                    placeholder="追加修正说明…"
                    value={noteById[x.id] ?? ""}
                    onChange={(e) => setNoteById((prev) => ({ ...prev, [x.id]: e.target.value }))}
                  />
                  <button type="button" className="auth-tab" onClick={() => addCorrection(x.id)}>追加修正</button>
                </div>
              ) : null}
            </div>
          );
        })
      )}
    </div>
  );
}
