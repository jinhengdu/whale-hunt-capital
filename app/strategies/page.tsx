"use client";

import { useEffect, useState } from "react";
import { useMe } from "@/components/market-sections";

// 交易策略：Supabase strategies 表。读取公开；撰写/编辑仅限内部研究账号。
type Strategy = {
  id: string;
  name: string;
  family: string;
  basis: string;
  conditions: string;
  entry_rules: string;
  exit_rules: string;
  invalidation: string;
  position_rules: string;
  stop_rules: string;
  performance_note: string;
  updated_at: string;
};

const EMPTY: Omit<Strategy, "id" | "updated_at"> = {
  name: "",
  family: "",
  basis: "",
  conditions: "",
  entry_rules: "",
  exit_rules: "",
  invalidation: "",
  position_rules: "",
  stop_rules: "",
  performance_note: "",
};

type FormKey = keyof typeof EMPTY;

const FIELDS: { key: FormKey; label: string }[] = [
  { key: "basis", label: "逻辑基础" },
  { key: "conditions", label: "适用条件" },
  { key: "entry_rules", label: "入场规则" },
  { key: "exit_rules", label: "出场规则" },
  { key: "invalidation", label: "失效条件" },
  { key: "position_rules", label: "仓位规则" },
  { key: "stop_rules", label: "止损规则" },
];

export default function StrategiesPage() {
  const { me, isInternal } = useMe();
  const [items, setItems] = useState<Strategy[]>([]);
  const [family, setFamily] = useState("全部");
  const [openId, setOpenId] = useState<string | null>(null);
  const [form, setForm] = useState<typeof EMPTY>(EMPTY);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const [loading, setLoading] = useState(true);

  const load = async () => {
    try {
      const r = await fetch("/api/strategies");
      const d = await r.json();
      setItems(Array.isArray(d?.items) ? d.items : []);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    load();
  }, []);

  const families = ["全部", ...Array.from(new Set(items.map((x) => x.family).filter(Boolean)))];
  const shown = family === "全部" ? items : items.filter((x) => x.family === family);

  const startNew = () => {
    setForm(EMPTY);
    setEditingId(null);
    setMsg("");
  };
  const startEdit = (s: Strategy) => {
    setForm({
      name: s.name,
      family: s.family,
      basis: s.basis,
      conditions: s.conditions,
      entry_rules: s.entry_rules,
      exit_rules: s.exit_rules,
      invalidation: s.invalidation,
      position_rules: s.position_rules,
      stop_rules: s.stop_rules,
      performance_note: s.performance_note,
    });
    setEditingId(s.id);
    setMsg("");
  };
  const submit = async () => {
    if (!form.name.trim()) {
      setMsg("策略名称必填");
      return;
    }
    const r = await fetch("/api/strategies", {
      method: editingId ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(editingId ? { ...form, id: editingId } : form),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) {
      setMsg(d?.error ?? "保存失败");
      return;
    }
    setMsg("已保存");
    setForm(EMPTY);
    setEditingId(null);
    load();
  };
  const remove = async (id: string) => {
    if (!confirm("确定删除这条策略吗？")) return;
    await fetch("/api/strategies", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    load();
  };

  return (
    <div className="container">
      <div className="page-head">
        <div className="eyebrow">TRADING STRATEGIES</div>
        <h1>交易策略</h1>
        <p>建立规则明确、可回测、具有失效条件的策略档案。每条策略都写明逻辑、条件、入场出场与止损，策略本身不预测收益。</p>
      </div>

      {isInternal ? (
        <div className="card" style={{ marginBottom: 24 }}>
          <span className="tag">INTERNAL</span>
          <h3>{editingId ? "编辑策略" : "新增策略"}</h3>
          <div className="grid grid-2">
            <div>
              <label className="label">策略名称</label>
              <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div>
              <label className="label">策略家族（如 趋势策略 / 技术指标 / 纪律模块）</label>
              <input className="input" value={form.family} onChange={(e) => setForm({ ...form, family: e.target.value })} />
            </div>
          </div>
          {FIELDS.map((f) => (
            <div key={f.key}>
              <label className="label">{f.label}</label>
              <textarea
                className="input"
                style={{ minHeight: 64, resize: "vertical", fontFamily: "inherit", lineHeight: 1.7 }}
                value={form[f.key] as string}
                onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
              />
            </div>
          ))}
          <div>
            <label className="label">表现备注（可选）</label>
            <input className="input" value={form.performance_note} onChange={(e) => setForm({ ...form, performance_note: e.target.value })} />
          </div>
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
            <button type="button" className="btn" onClick={submit}>{editingId ? "保存修改" : "发布策略"}</button>
            {editingId ? <button type="button" className="btn secondary" onClick={startNew}>取消编辑</button> : null}
            {msg ? <span className="muted" style={{ fontSize: 13 }}>{msg}</span> : null}
          </div>
        </div>
      ) : null}

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 18 }}>
        {families.map((f) => (
          <button key={f} type="button" className={`auth-tab${family === f ? " active" : ""}`} onClick={() => setFamily(f)}>
            {f}
          </button>
        ))}
      </div>

      {loading ? (
        <p className="loading">正在加载策略…</p>
      ) : shown.length === 0 ? (
        <div className="notice">暂无策略。策略由内部研究账号在后台发布，发布后会在此展示。</div>
      ) : (
        shown.map((s) => (
          <div key={s.id} className="card" style={{ marginBottom: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
              <div>
                <span className="tag">{s.family || "策略"}</span>
                <h3 style={{ fontSize: 19 }}>{s.name}</h3>
              </div>
              <div style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
                <button type="button" className="auth-tab" onClick={() => setOpenId(openId === s.id ? null : s.id)}>
                  {openId === s.id ? "收起详情" : "查看详情"}
                </button>
                {isInternal ? (
                  <>
                    <button type="button" className="auth-tab" onClick={() => startEdit(s)}>编辑</button>
                    <button type="button" className="auth-tab" onClick={() => remove(s.id)}>删除</button>
                  </>
                ) : null}
              </div>
            </div>
            <p style={{ marginTop: 8 }}>{s.basis}</p>
            {openId === s.id ? (
              <div style={{ marginTop: 14 }}>
                {FIELDS.slice(1).map((f) => (
                  <div key={f.key} style={{ padding: "10px 0", borderTop: "1px solid var(--line)" }}>
                    <div className="label">{f.label}</div>
                    <div style={{ fontSize: 14, lineHeight: 1.8, marginTop: 4 }}>{s[f.key] || "—"}</div>
                  </div>
                ))}
                {s.performance_note ? (
                  <div style={{ padding: "10px 0", borderTop: "1px solid var(--line)" }}>
                    <div className="label">表现备注</div>
                    <div style={{ fontSize: 14, lineHeight: 1.8, marginTop: 4 }}>{s.performance_note}</div>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        ))
      )}
      {!me ? <p className="muted" style={{ fontSize: 12 }}>策略内容公开可读；登录内部研究账号后可撰写与编辑。</p> : null}
    </div>
  );
}
