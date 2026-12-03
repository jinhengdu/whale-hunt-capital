"use client";

import { useEffect, useMemo, useState } from "react";
import { useMe } from "@/components/market-sections";
import { useLanguage } from "@/lib/i18n";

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
  settlement_rule: string;
  resolved_at: string | null;
  resolved_by: string | null;
  created_at: string;
};

type Correction = { id: string; prediction_id: string; note: string; created_at: string };

type AuditEntry = {
  id: string;
  prediction_id: string;
  action: string;
  actor_member_id: string | null;
  old_outcome: string | null;
  new_outcome: string | null;
  reason: string | null;
  created_at: string;
};

const BUCKETS = [
  { label: "0–20%", min: 0, max: 20 },
  { label: "20–40%", min: 20, max: 40 },
  { label: "40–60%", min: 40, max: 60 },
  { label: "60–80%", min: 60, max: 80 },
  { label: "80–100%", min: 80, max: 101 },
];

export default function TrackRecordPage() {
  const { t, locale } = useLanguage();
  const timeLocale = locale === "zh" ? "zh-CN" : "en-US";
  const { isInternal } = useMe();
  const [items, setItems] = useState<Prediction[]>([]);
  const [corrections, setCorrections] = useState<Correction[]>([]);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [resolvers, setResolvers] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState("");
  const [subject, setSubject] = useState("");
  const [judgment, setJudgment] = useState("");
  const [horizon, setHorizon] = useState("");
  const [targetRange, setTargetRange] = useState("");
  const [invalidation, setInvalidation] = useState("");
  const [settlementRule, setSettlementRule] = useState("");
  const [probability, setProbability] = useState("60");
  const [noteById, setNoteById] = useState<Record<string, string>>({});
  const [reasonById, setReasonById] = useState<Record<string, string>>({});

  const load = async () => {
    try {
      const r = await fetch("/api/predictions");
      const d = await r.json();
      setItems(Array.isArray(d?.items) ? d.items : []);
      setCorrections(Array.isArray(d?.corrections) ? d.corrections : []);
      setAudit(Array.isArray(d?.audit) ? d.audit : []);
      setResolvers(typeof d?.resolvers === "object" && d.resolvers !== null ? d.resolvers : {});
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
      setMsg(t("track.needSubject"));
      return;
    }
    const p = Number(probability);
    if (!Number.isFinite(p) || p < 0 || p > 100) {
      setMsg(t("track.needProb"));
      return;
    }
    const r = await fetch("/api/predictions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ subject: subject.trim(), judgment: judgment.trim(), horizon, target_range: targetRange, invalidation, settlement_rule: settlementRule.trim(), probability: p }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) {
      setMsg(d?.error ?? t("track.publishFail"));
      return;
    }
    setMsg(t("track.published"));
    setSubject("");
    setJudgment("");
    setHorizon("");
    setTargetRange("");
    setInvalidation("");
    setSettlementRule("");
    setProbability("60");
    load();
  };

  const resolve = async (id: string, outcome: string) => {
    const reason = (reasonById[id] ?? "").trim();
    const r = await fetch("/api/predictions/resolve", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, outcome, reason }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) {
      setMsg(d?.error ?? t("track.resolveFail"));
      return;
    }
    setMsg("");
    setReasonById((prev) => ({ ...prev, [id]: "" }));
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
        <h1>{t("track.title")}</h1>
        <p>{t("track.intro")}</p>
      </div>

      <div className="grid grid-4" style={{ marginBottom: 20 }}>
        <div className="card"><div className="metric-label">{t("track.total")}</div><div className="metric-value">{stats.total}</div></div>
        <div className="card"><div className="metric-label">{t("track.resolved")}</div><div className="metric-value">{stats.resolved}</div></div>
        <div className="card">
          <div className="metric-label">{t("track.accuracy")}</div>
          <div className="metric-value">{stats.accuracy !== null ? `${stats.accuracy.toFixed(1)}%` : "—"}</div>
          <div className="muted" style={{ fontSize: 12 }}>{t("track.correctOf", { a: stats.correct, b: stats.resolved })}</div>
        </div>
        <div className="card">
          <div className="metric-label">{t("track.brier")}</div>
          <div className="metric-value">{stats.brier !== null ? stats.brier.toFixed(3) : "—"}</div>
          <div className="muted" style={{ fontSize: 12 }}>{t("track.brierNote")}</div>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 24 }}>
        <div className="metric-label">{t("track.buckets")}</div>
        <div style={{ overflowX: "auto", marginTop: 10 }}>
          <table className="table">
            <thead><tr><th>{t("track.thBucket")}</th><th>{t("track.thResolved")}</th><th>{t("track.thHitRate")}</th><th>{t("track.thCalibration")}</th></tr></thead>
            <tbody>
              {stats.buckets.map((b) => (
                <tr key={b.label}>
                  <td>{b.label}</td>
                  <td>{b.n}</td>
                  <td>{b.rate !== null ? `${b.rate.toFixed(1)}%` : "—"}</td>
                  <td className="muted">
                    {b.n === 0 ? t("track.noResolved") : t("track.calibration", { label: b.label })}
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
          <h3>{t("track.publishTitle")}</h3>
          <label className="label">{t("track.subject")}</label>
          <input className="input" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder={t("track.subjectPh")} />
          <label className="label">{t("track.judgment")}</label>
          <textarea className="input" style={{ minHeight: 64, resize: "vertical", fontFamily: "inherit", lineHeight: 1.7 }} value={judgment} onChange={(e) => setJudgment(e.target.value)} placeholder={t("track.judgmentPh")} />
          <div className="grid grid-2">
            <div>
              <label className="label">{t("track.horizon")}</label>
              <input className="input" value={horizon} onChange={(e) => setHorizon(e.target.value)} placeholder={t("track.horizonPh")} />
            </div>
            <div>
              <label className="label">{t("track.target")}</label>
              <input className="input" value={targetRange} onChange={(e) => setTargetRange(e.target.value)} placeholder={t("track.targetPh")} />
            </div>
          </div>
          <label className="label">{t("track.invalidation")}</label>
          <input className="input" value={invalidation} onChange={(e) => setInvalidation(e.target.value)} placeholder={t("track.invalidationPh")} />
          <label className="label">{t("track.settlementRule")}</label>
          <input className="input" value={settlementRule} onChange={(e) => setSettlementRule(e.target.value)} placeholder={t("track.settlementRulePh")} />
          <label className="label">{t("track.probability")}</label>
          <input className="input" value={probability} onChange={(e) => setProbability(e.target.value)} inputMode="decimal" />
          <button type="button" className="btn" onClick={publish}>{t("track.publishBtn")}</button>
          {msg ? <span className="muted" style={{ fontSize: 13, marginLeft: 10 }}>{msg}</span> : null}
        </div>
      ) : null}

      {loading ? (
        <p className="loading">{t("track.loading")}</p>
      ) : items.length === 0 ? (
        <div className="notice">{t("track.none")}</div>
      ) : (
        items.map((x) => {
          const corr = corrections.filter((c) => c.prediction_id === x.id);
          const outcomeLabel = x.outcome === "correct" ? t("track.correct") : x.outcome === "wrong" ? t("track.wrong") : t("track.pending");
          return (
            <div key={x.id} className="card" style={{ marginBottom: 16 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                <div>
                  <span className="tag">{outcomeLabel}</span>
                  <span className="tag" style={{ marginLeft: 6 }}>{t("track.probLabel")} {x.probability}%</span>
                  <h3 style={{ fontSize: 19 }}>{x.subject}</h3>
                  <div className="muted" style={{ fontSize: 12 }}>
                    {t("track.publishedAt")} {new Date(x.created_at).toLocaleString(timeLocale, { hour12: false })}
                    {x.horizon ? ` · ${t("track.horizonLabel")}${x.horizon}` : ""}
                  </div>
                </div>
              </div>
              <p style={{ marginTop: 10 }}>{x.judgment}</p>
              <div className="muted" style={{ fontSize: 13, lineHeight: 1.8 }}>
                {x.target_range ? <div>{t("track.targetLabel")}{x.target_range}</div> : null}
                {x.invalidation ? <div>{t("track.invalidationLabel")}{x.invalidation}</div> : null}
                {x.settlement_rule ? <div>{t("track.settlementRuleLabel")}{x.settlement_rule}</div> : null}
                {x.outcome !== "pending" && x.resolved_at ? (
                  <div>
                    {t("track.settledAtLabel")}{new Date(x.resolved_at).toLocaleString(timeLocale, { hour12: false })}
                    {x.resolved_by ? ` · ${t("track.settledByLabel")}${resolvers[x.resolved_by] ?? x.resolved_by}` : ""}
                  </div>
                ) : null}
              </div>
              {corr.length > 0 ? (
                <div style={{ marginTop: 12, borderTop: "1px solid var(--line)", paddingTop: 10 }}>
                  <div className="label">{t("track.corrections")}</div>
                  {corr.map((c) => (
                    <div key={c.id} style={{ fontSize: 13, lineHeight: 1.8, marginTop: 6 }}>
                      <span className="muted">{new Date(c.created_at).toLocaleString(timeLocale, { hour12: false })} · </span>
                      {c.note}
                    </div>
                  ))}
                </div>
              ) : null}
              {isInternal && audit.filter((a) => a.prediction_id === x.id).length > 0 ? (
                <div style={{ marginTop: 12, borderTop: "1px solid var(--line)", paddingTop: 10 }}>
                  <div className="label">{t("track.history")}</div>
                  {audit.filter((a) => a.prediction_id === x.id).map((a) => {
                    const actionLabel =
                      a.action === "create" ? t("track.actionCreate")
                      : a.action === "resolve" ? t("track.actionResolve")
                      : a.action === "correct" ? t("track.actionCorrect")
                      : t("track.actionReopen");
                    const outLabel = (o: string | null) =>
                      o === "correct" ? t("track.correct") : o === "wrong" ? t("track.wrong") : o === "pending" ? t("track.pending") : "—";
                    return (
                      <div key={a.id} style={{ fontSize: 13, lineHeight: 1.8, marginTop: 6 }}>
                        <span className="muted">{new Date(a.created_at).toLocaleString(timeLocale, { hour12: false })} · </span>
                        {a.actor_member_id ? `${resolvers[a.actor_member_id] ?? a.actor_member_id}：` : ""}
                        {actionLabel}
                        {a.old_outcome !== null || a.new_outcome !== null ? `（${outLabel(a.old_outcome)} → ${outLabel(a.new_outcome)}）` : ""}
                        {a.reason ? `，${a.reason}` : ""}
                      </div>
                    );
                  })}
                </div>
              ) : null}
              {isInternal ? (
                <div style={{ marginTop: 14, display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                  <button type="button" className="auth-tab" onClick={() => resolve(x.id, "correct")}>{t("track.markCorrect")}</button>
                  <button type="button" className="auth-tab" onClick={() => resolve(x.id, "wrong")}>{t("track.markWrong")}</button>
                  <button type="button" className="auth-tab" onClick={() => resolve(x.id, "pending")}>{t("track.backPending")}</button>
                  <input
                    className="input"
                    style={{ maxWidth: 320, margin: 0 }}
                    placeholder={t("track.reasonPh")}
                    value={reasonById[x.id] ?? ""}
                    onChange={(e) => setReasonById((prev) => ({ ...prev, [x.id]: e.target.value }))}
                  />
                  <input
                    className="input"
                    style={{ maxWidth: 320, margin: 0 }}
                    placeholder={t("track.correctionPh")}
                    value={noteById[x.id] ?? ""}
                    onChange={(e) => setNoteById((prev) => ({ ...prev, [x.id]: e.target.value }))}
                  />
                  <button type="button" className="auth-tab" onClick={() => addCorrection(x.id)}>{t("track.addCorrection")}</button>
                </div>
              ) : null}
              {isInternal && x.outcome !== "pending" ? (
                <div className="muted" style={{ fontSize: 12, marginTop: 8 }}>{t("track.flipNote")}</div>
              ) : null}
            </div>
          );
        })
      )}
    </div>
  );
}
