"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useLanguage } from "@/lib/i18n";

// 概率实验室：拖动滑杆，实时模拟 160 条资金曲线。
// 每笔交易：以胜率 p 赢得 盈亏比×仓位，以 1-p 输掉仓位（复利）。
// 全部计算在浏览器本地完成；带种子，同一组参数+种子结果可复现。
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Preset = { key: string; labelKey: "lab.preset.steady" | "lab.preset.balanced" | "lab.preset.aggressive" | "lab.preset.gambler"; winRate: number; payoff: number; position: number };
const PRESETS: Preset[] = [
  { key: "steady", labelKey: "lab.preset.steady", winRate: 60, payoff: 1.2, position: 5 },
  { key: "balanced", labelKey: "lab.preset.balanced", winRate: 55, payoff: 1.5, position: 10 },
  { key: "aggressive", labelKey: "lab.preset.aggressive", winRate: 50, payoff: 2, position: 20 },
  { key: "gambler", labelKey: "lab.preset.gambler", winRate: 45, payoff: 3, position: 40 },
];

function Slider({
  label,
  value,
  min,
  max,
  step,
  unit,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  onChange: (v: number) => void;
}) {
  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
        <label className="label">{label}</label>
        <span className="result" style={{ fontSize: 18 }}>
          {value}
          {unit}
        </span>
      </div>
      <input
        type="range"
        className="lab-slider"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-label={label}
      />
    </div>
  );
}

function fmtX(v: number): string {
  if (!Number.isFinite(v) || v >= 10000) return ">10,000×";
  if (v >= 100) return `${v.toFixed(0)}×`;
  return `${v.toFixed(2)}×`;
}

export default function ProbabilityLab() {
  const { t } = useLanguage();
  const [winRate, setWinRate] = useState(55);
  const [payoff, setPayoff] = useState(1.5);
  const [position, setPosition] = useState(10);
  const [trades, setTrades] = useState(200);
  const [seed, setSeed] = useState(20261212);
  const [preset, setPreset] = useState<string>("balanced");

  const sim = useMemo(() => {
    const p = winRate / 100;
    const f = position / 100;
    const N = 160;
    const rng = mulberry32(seed);
    const step = Math.max(1, Math.floor(trades / 100));
    const paths: number[][] = [];
    const finals: number[] = [];
    let halved = 0;
    let ruined = 0;
    for (let i = 0; i < N; i++) {
      let equity = 1;
      let minEquity = 1;
      const pts: number[] = [1];
      for (let j = 1; j <= trades; j++) {
        equity *= rng() < p ? 1 + f * payoff : 1 - f;
        if (equity < minEquity) minEquity = equity;
        if (j % step === 0 || j === trades) pts.push(equity);
      }
      paths.push(pts);
      finals.push(equity);
      if (minEquity < 0.5) halved++;
      if (minEquity < 0.1) ruined++;
    }
    const sorted = [...finals].sort((a, b) => a - b);
    const pct = (q: number) => sorted[Math.min(N - 1, Math.floor(q * N))];
    const ev = p * payoff - (1 - p); // 每冒 1 单位风险的期望收益
    const kelly = payoff > 0 ? p - (1 - p) / payoff : 0;
    return {
      paths,
      median: pct(0.5),
      p10: pct(0.1),
      p90: pct(0.9),
      halvedPct: (halved / N) * 100,
      ruinedPct: (ruined / N) * 100,
      evPct: ev * f * 100,
      kellyPct: kelly * 100,
    };
  }, [winRate, payoff, position, trades, seed]);

  // SVG 坐标：x = 交易进度，y = log10(净值)，范围钳制 [-2, 2.5]
  const W = 720;
  const H = 300;
  const PAD = 8;
  const yOf = (equity: number) => {
    const ly = Math.max(-2, Math.min(2.5, Math.log10(Math.max(equity, 1e-9))));
    return PAD + ((2.5 - ly) / 4.5) * (H - PAD * 2);
  };
  const gridLevels = [0.1, 0.5, 1, 2, 5, 10];
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Canvas 绘制（替代 160 条 SVG path）：拖滑杆时只重画一张画布，不卡顿。
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, W, H);
    for (const g of gridLevels) {
      const y = yOf(g);
      ctx.strokeStyle = g === 1 ? "#8b7447" : "#26313b";
      ctx.lineWidth = g === 1 ? 1.2 : 0.6;
      ctx.setLineDash(g === 1 ? [] : [4, 4]);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#99a4ae";
      ctx.font = "11px monospace";
      ctx.fillText(`${g}×`, 6, y - 4);
    }
    ctx.lineWidth = 1;
    for (const pts of sim.paths) {
      const final = pts[pts.length - 1];
      ctx.strokeStyle = final >= 1 ? "rgba(72,199,154,0.28)" : "rgba(237,119,119,0.28)";
      ctx.beginPath();
      pts.forEach((v, j) => {
        const x = (j / (pts.length - 1)) * W;
        const y = yOf(v);
        if (j === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sim]);

  const verdict =
    sim.evPct <= 0
      ? t("lab.verdict.negative")
      : sim.halvedPct >= 40
        ? t("lab.verdict.danger")
        : position > Math.max(sim.kellyPct, 0) && sim.kellyPct > 0
          ? t("lab.verdict.overbet")
          : t("lab.verdict.ok");

  const applyPreset = (pr: Preset) => {
    setPreset(pr.key);
    setWinRate(pr.winRate);
    setPayoff(pr.payoff);
    setPosition(pr.position);
  };

  return (
    <div className="card" style={{ marginBottom: 14 }}>
      <span className="tag">PROBABILITY LAB</span>
      <h3 style={{ fontSize: 20 }}>{t("lab.title")}</h3>
      <p>{t("lab.intro")}</p>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "16px 0 4px" }}>
        {PRESETS.map((pr) => (
          <button
            key={pr.key}
            type="button"
            className={`auth-tab${preset === pr.key ? " active" : ""}`}
            onClick={() => applyPreset(pr)}
          >
            {t(pr.labelKey)}
          </button>
        ))}
        <button
          type="button"
          className="auth-tab"
          onClick={() => setSeed(Math.floor(Math.random() * 100000000))}
        >
          {t("lab.rerun")}
        </button>
      </div>

      <div className="grid grid-2" style={{ marginTop: 12 }}>
        <Slider label={t("lab.winRate")} value={winRate} min={30} max={80} step={1} unit="%" onChange={(v) => { setWinRate(v); setPreset(""); }} />
        <Slider label={t("lab.payoff")} value={payoff} min={0.5} max={4} step={0.1} unit="" onChange={(v) => { setPayoff(v); setPreset(""); }} />
        <Slider label={t("lab.position")} value={position} min={1} max={50} step={1} unit="%" onChange={(v) => { setPosition(v); setPreset(""); }} />
        <Slider label={t("lab.trades")} value={trades} min={50} max={500} step={10} unit="" onChange={setTrades} />
      </div>

      <div style={{ marginTop: 14, border: "1px solid var(--line)", borderRadius: 8, background: "#080d12", overflow: "hidden" }}>
        <canvas ref={canvasRef} style={{ width: "100%", height: "auto", display: "block", aspectRatio: "720 / 300" }} role="img" aria-label={t("lab.chartLabel")} />
      </div>

      <div className="grid grid-4" style={{ marginTop: 16 }}>
        <div>
          <div className="label">{t("lab.median")}</div>
          <div className="result">{fmtX(sim.median)}</div>
        </div>
        <div>
          <div className="label">{t("lab.range")}</div>
          <div className="result" style={{ fontSize: 19 }}>
            {fmtX(sim.p10)} – {fmtX(sim.p90)}
          </div>
        </div>
        <div>
          <div className="label">{t("lab.halved")}</div>
          <div className="result" style={{ color: sim.halvedPct >= 40 ? "var(--red)" : undefined }}>
            {sim.halvedPct.toFixed(0)}%
          </div>
        </div>
        <div>
          <div className="label">{t("lab.kelly")}</div>
          <div className="result">{sim.kellyPct > 0 ? `${sim.kellyPct.toFixed(1)}%` : "—"}</div>
        </div>
      </div>
      <p className="muted" style={{ marginTop: 12 }}>
        {t("lab.ev", { ev: `${sim.evPct >= 0 ? "+" : ""}${sim.evPct.toFixed(2)}%`, ruined: sim.ruinedPct.toFixed(0) })}
      </p>
      <div className="notice" style={{ marginBottom: 0 }}>{verdict}</div>
    </div>
  );
}
