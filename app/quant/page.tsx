"use client";

import { useMemo, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { Histogram, LineChart } from "@/components/mini-chart";
import ProbabilityLab from "@/components/probability-lab";

// mulberry32：可复现的伪随机数发生器（蒙特卡洛种子用）。
// 同一字符串种子 → 同一随机数序列 → 同一模拟结果。
function hashSeed(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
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

// 量化实验室：6 个纯前端计算工具。示例参数与结果说明均为教学演示，不代表真实策略表现。
function Num({ label, value, setValue }: { label: string; value: string; setValue: (v: string) => void }) {
  return (
    <div>
      <label className="label">{label}</label>
      <input className="input" value={value} onChange={(e) => setValue(e.target.value)} inputMode="decimal" />
    </div>
  );
}

function ToolCard({ tag, title, children, note }: { tag: string; title: string; children: React.ReactNode; note: string }) {
  return (
    <div className="card">
      <span className="tag">{tag}</span>
      <h3>{title}</h3>
      {children}
      <p className="muted" style={{ marginTop: 12 }}>{note}</p>
    </div>
  );
}

// 1. 仓位与风险计算器（原有，保留）——做多 / 做空双向：
// 做多：止损在入场下方，数量 = 风险金额 ÷（入场 − 止损）；
// 做空：止损在入场上方，数量 = 风险金额 ÷（止损 − 入场）。
function PositionTool() {
  const { t } = useLanguage();
  const [capital, setCapital] = useState("10000");
  const [risk, setRisk] = useState("1");
  const [entry, setEntry] = useState("100");
  const [stop, setStop] = useState("98");
  const [dir, setDir] = useState<"long" | "short">("long");
  const c = Number(capital) || 0;
  const r = Number(risk) || 0;
  const e = Number(entry) || 0;
  const s = Number(stop) || 0;
  const riskCash = (c * r) / 100;
  const qty =
    dir === "long"
      ? e > s && s > 0
        ? riskCash / (e - s)
        : 0
      : s > e && e > 0
        ? riskCash / (s - e)
        : 0;
  return (
    <ToolCard tag="POSITION SIZING" title={t("quant.tool1.title")} note={t("quant.tool1.note")}>
      <div style={{ marginBottom: 4 }}>
        <span className="label">{t("quant.tool1.dir")}</span>
        <div style={{ display: "flex", gap: 8, marginTop: 6 }}>
          <button type="button" className={`auth-tab${dir === "long" ? " active" : ""}`} onClick={() => setDir("long")}>
            {t("quant.tool1.long")}
          </button>
          <button type="button" className={`auth-tab${dir === "short" ? " active" : ""}`} onClick={() => setDir("short")}>
            {t("quant.tool1.short")}
          </button>
        </div>
      </div>
      <Num label={t("quant.tool1.capital")} value={capital} setValue={setCapital} />
      <Num label={t("quant.tool1.risk")} value={risk} setValue={setRisk} />
      <Num label={t("quant.tool1.entry")} value={entry} setValue={setEntry} />
      <Num label={t("quant.tool1.stop")} value={stop} setValue={setStop} />
      <div className="grid grid-2">
        <div><div className="label">{t("quant.tool1.maxLoss")}</div><div className="result">{riskCash.toFixed(2)}</div></div>
        <div><div className="label">{t("quant.tool1.qty")}</div><div className="result">{qty.toFixed(5)}</div></div>
      </div>
    </ToolCard>
  );
}

// 2. 概率计算器：二项分布——n 次独立试验中至少 k 次成功的概率
function ProbabilityTool() {
  const { t } = useLanguage();
  const [n, setN] = useState("10");
  const [k, setK] = useState("6");
  const [p, setP] = useState("50");
  const res = useMemo(() => {
    const rawN = Math.floor(Number(n) || 0);
    // 直接按输入的 n 计算，不再静默钳制到 100；对数空间逐项递推，大 n 时组合数也不会溢出。
    // 仅设 10000 的防呆上限（避免极端输入卡死页面），触发时在下方明确提示实际使用的 n。
    const nn = Math.max(0, Math.min(10000, rawN));
    const kk = Math.max(0, Math.floor(Number(k) || 0));
    const pp = Math.max(0, Math.min(100, Number(p) || 0)) / 100;
    const logP = pp > 0 ? Math.log(pp) : -Infinity;
    const logQ = pp < 1 ? Math.log(1 - pp) : -Infinity;
    let atLeast = 0;
    let exactly = 0;
    if (kk <= nn) {
      let logC = 0; // log C(nn, 0)
      for (let i = 0; i <= nn; i++) {
        if (i > 0) logC += Math.log(nn - i + 1) - Math.log(i);
        let logTerm = logC;
        if (i > 0) logTerm += logP === -Infinity ? -Infinity : i * logP;
        if (nn - i > 0) logTerm += logQ === -Infinity ? -Infinity : (nn - i) * logQ;
        const term = Math.exp(logTerm);
        if (i >= kk) atLeast += term;
        if (i === kk) exactly = term;
      }
    }
    return { atLeast: atLeast * 100, exactly: exactly * 100, ev: nn * pp, clamped: rawN > 10000, usedN: nn };
  }, [n, k, p]);
  return (
    <ToolCard
      tag="PROBABILITY"
      title={t("quant.tool2.title")}
      note={t("quant.tool2.note")}
    >
      <Num label={t("quant.tool2.n")} value={n} setValue={setN} />
      <Num label={t("quant.tool2.k")} value={k} setValue={setK} />
      <Num label={t("quant.tool2.p")} value={p} setValue={setP} />
      <div className="grid grid-2">
        <div><div className="label">{t("quant.tool2.atLeast")}</div><div className="result">{res.atLeast.toFixed(1)}%</div></div>
        <div><div className="label">{t("quant.tool2.exactly")}</div><div className="result">{res.exactly.toFixed(1)}%</div></div>
      </div>
      <p className="muted">{t("quant.tool2.ev", { n: res.ev.toFixed(1) })}</p>
      {res.clamped && <p className="muted">{t("quant.tool2.clamped", { n: res.usedN })}</p>}
    </ToolCard>
  );
}

// 3. 蒙特卡洛模拟器：2000 条路径。
// 带种子：同一组参数 + 同一种子 → 同一结果（mulberry32 + Box-Muller）。
// 输入或种子改变时重新模拟（useMemo），不是"每次点击"——旧文案说法不准，已改。
function MonteCarloTool() {
  const { t } = useLanguage();
  const [start, setStart] = useState("100");
  const [mu, setMu] = useState("8");
  const [sigma, setSigma] = useState("30");
  const [days, setDays] = useState("365");
  const [seed, setSeed] = useState("42");
  const res = useMemo(() => {
    const s0 = Number(start) || 100;
    // 7×24 交易市场：一年按 365 天折算（不是股市的 252 个交易日）。
    const m = (Number(mu) || 0) / 100 / 365;
    const v = (Number(sigma) || 0) / 100 / Math.sqrt(365);
    const T = Math.max(1, Math.min(1260, Math.floor(Number(days) || 365)));
    const N = 2000;
    const rng = mulberry32(hashSeed(seed.trim() === "" ? "42" : seed));
    const finals: number[] = [];
    let minFinal = Infinity;
    let maxFinal = -Infinity;
    for (let i = 0; i < N; i++) {
      let price = s0;
      for (let t = 0; t < T; t++) {
        const u1 = rng() || 1e-9;
        const u2 = rng();
        const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
        price *= Math.exp(m - (v * v) / 2 + v * z);
      }
      finals.push(price);
      if (price < minFinal) minFinal = price;
      if (price > maxFinal) maxFinal = price;
    }
    finals.sort((a, b) => a - b);
    const pct = (q: number) => finals[Math.min(N - 1, Math.max(0, Math.floor(q * N)))];
    const below = finals.filter((x) => x < s0).length / N;
    return {
      p5: pct(0.05),
      p50: pct(0.5),
      p95: pct(0.95),
      below: below * 100,
      min: minFinal,
      max: maxFinal,
      finals,
    };
  }, [start, mu, sigma, days, seed]);
  return (
    <ToolCard
      tag="MONTE CARLO"
      title={t("quant.tool3.title")}
      note={t("quant.tool3.note")}
    >
      <Num label={t("quant.tool3.start")} value={start} setValue={setStart} />
      <Num label={t("quant.tool3.mu")} value={mu} setValue={setMu} />
      <Num label={t("quant.tool3.sigma")} value={sigma} setValue={setSigma} />
      <Num label={t("quant.tool3.days")} value={days} setValue={setDays} />
      <div style={{ display: "flex", gap: 8, alignItems: "flex-end" }}>
        <div style={{ flex: 1 }}>
          <Num label={t("quant.tool3.seed")} value={seed} setValue={setSeed} />
        </div>
        <button
          type="button"
          className="auth-tab"
          style={{ marginBottom: 15, whiteSpace: "nowrap" }}
          onClick={() => setSeed(String(Math.floor(Math.random() * 100000)))}
        >
          {t("quant.tool3.newSeed")}
        </button>
      </div>
      <div className="grid grid-2">
        <div><div className="label">{t("quant.tool3.p5")}</div><div className="result">{res.p5.toFixed(2)}</div></div>
        <div><div className="label">{t("quant.tool3.p50")}</div><div className="result">{res.p50.toFixed(2)}</div></div>
        <div><div className="label">{t("quant.tool3.p95")}</div><div className="result">{res.p95.toFixed(2)}</div></div>
        <div><div className="label">{t("quant.tool3.below")}</div><div className="result">{res.below.toFixed(1)}%</div></div>
      </div>
      <p className="muted">{t("quant.tool3.range", { min: res.min.toFixed(2), max: res.max.toFixed(2) })}</p>
      <div style={{ marginTop: 12 }}>
        <div className="label">{t("quant.tool3.hist")}</div>
        <Histogram values={res.finals} bins={20} height={180} />
      </div>
    </ToolCard>
  );
}

// 4. 凯利公式计算器
function KellyTool() {
  const { t } = useLanguage();
  const [winRate, setWinRate] = useState("55");
  const [winLoss, setWinLoss] = useState("1.5");
  // 硬上限 25%：单笔仓位不超过本金的 1/4（文案 quant.tool4.note 承诺的硬上限）。
  // 半凯利/四分之一凯利按封顶后的全额凯利折算，保持 1 : 1/2 : 1/4 的比例。
  const KELLY_CAP = 0.25;
  const res = useMemo(() => {
    const p = Math.max(0, Math.min(100, Number(winRate) || 0)) / 100;
    const b = Number(winLoss) || 0;
    const raw = b > 0 ? p - (1 - p) / b : 0;
    // 1e-9 容差：避免浮点误差让理论值恰好等于上限时（默认 p=55%、b=1.5 理论值正好 25%）误判为触及上限。
    const capped = raw > KELLY_CAP + 1e-9;
    const f = capped ? KELLY_CAP : raw;
    return { full: f * 100, half: (f / 2) * 100, quarter: (f / 4) * 100, capped, raw: raw * 100 };
  }, [winRate, winLoss]);
  return (
    <ToolCard
      tag="KELLY CRITERION"
      title={t("quant.tool4.title")}
      note={t("quant.tool4.note")}
    >
      <Num label={t("quant.tool4.winRate")} value={winRate} setValue={setWinRate} />
      <Num label={t("quant.tool4.winLoss")} value={winLoss} setValue={setWinLoss} />
      <div className="grid grid-2">
        <div><div className="label">{t("quant.tool4.full")}</div><div className="result">{res.full.toFixed(1)}%</div></div>
        <div><div className="label">{t("quant.tool4.half")}</div><div className="result">{res.half.toFixed(1)}%</div></div>
      </div>
      <p className="muted">
        {t("quant.tool4.quarter")}{res.quarter.toFixed(1)}%{res.full <= 0 ? t("quant.tool4.nonPositive") : ""}{res.capped ? t("quant.tool4.capped", { raw: `${res.raw.toFixed(1)}%` }) : ""}
      </p>
    </ToolCard>
  );
}

// 5. 黄金白银比计算器
function GoldSilverTool() {
  const { t } = useLanguage();
  const [gold, setGold] = useState("3650");
  const [silver, setSilver] = useState("44");
  const ratio = useMemo(() => {
    const g = Number(gold) || 0;
    const s = Number(silver) || 0;
    return s > 0 ? g / s : 0;
  }, [gold, silver]);
  const verdict =
    ratio === 0 ? t("quant.tool5.empty") : ratio > 90 ? t("quant.tool5.high") : ratio < 60 ? t("quant.tool5.low") : t("quant.tool5.mid");
  return (
    <ToolCard
      tag="GOLD / SILVER"
      title={t("quant.tool5.title")}
      note={t("quant.tool5.note")}
    >
      <Num label={t("quant.tool5.gold")} value={gold} setValue={setGold} />
      <Num label={t("quant.tool5.silver")} value={silver} setValue={setSilver} />
      <div className="label">{t("quant.tool5.ratio")}</div>
      <div className="result">{ratio ? ratio.toFixed(2) : "—"}</div>
      <p className="muted">{verdict}</p>
    </ToolCard>
  );
}

// 6. 回撤分析器：输入一串净值，算最大回撤与恢复
// 净值 0 是合法输入（跌到 0 即亏光，100% 回撤）；负数与非数字无效，
// 明确列出并忽略，不再静默丢弃。
function DrawdownTool() {
  const { t } = useLanguage();
  const [text, setText] = useState("100, 105, 102, 110, 98, 95, 108, 115, 104, 120");
  const parsed = useMemo(() => {
    const tokens = text.split(/[,，\s]+/).filter((s) => s.length > 0);
    const vals: number[] = [];
    const invalid: string[] = [];
    tokens.forEach((tok, i) => {
      const v = Number(tok);
      if (!Number.isFinite(v) || v < 0) invalid.push(`#${i + 1} “${tok}”`);
      else vals.push(v);
    });
    if (vals.length < 2) return { invalid, res: null, vals, underwater: null };
    let maxDD = 0;
    let ddStart = 0;
    let ddEnd = 0;
    let curPeak = vals[0];
    let curPeakIdx = 0;
    // 水下曲线（相对前期高点的回撤，负数表示，0 为新高）：与最大回撤同一口径。
    const underwater: number[] = [];
    for (let i = 0; i < vals.length; i++) {
      if (vals[i] > curPeak) {
        curPeak = vals[i];
        curPeakIdx = i;
      }
      // 峰值为 0 时无法定义相对跌幅（从 0 起涨不算回撤），记为 0
      const dd = curPeak > 0 ? (curPeak - vals[i]) / curPeak : 0;
      underwater.push(-dd * 100);
      if (i > 0 && dd > maxDD) {
        maxDD = dd;
        ddStart = curPeakIdx;
        ddEnd = i;
      }
    }
    // 首个净值为 0 时区间总收益无定义（除以 0），显示为 —
    const total = vals[0] > 0 ? (vals[vals.length - 1] / vals[0] - 1) * 100 : null;
    return { invalid, res: { maxDD: maxDD * 100, ddStart: ddStart + 1, ddEnd: ddEnd + 1, total, count: vals.length }, vals, underwater };
  }, [text]);
  const { invalid, res, vals, underwater } = parsed;
  return (
    <ToolCard
      tag="DRAWDOWN"
      title={t("quant.tool6.title")}
      note={t("quant.tool6.note")}
    >
      <label className="label">{t("quant.tool6.series")}</label>
      <input className="input" value={text} onChange={(e) => setText(e.target.value)} />
      {invalid.length > 0 ? (
        <p className="muted">{t("quant.tool6.invalid", { list: invalid.join("、") })}</p>
      ) : null}
      {res ? (
        <div className="grid grid-2">
          <div><div className="label">{t("quant.tool6.maxDD")}</div><div className="result">{res.maxDD.toFixed(2)}%</div></div>
          <div><div className="label">{t("quant.tool6.total")}</div><div className="result">{res.total !== null ? `${res.total.toFixed(2)}%` : "—"}</div></div>
        </div>
      ) : (
        <p className="loading">{t("quant.tool6.need")}</p>
      )}
      {res ? (
        <p className="muted">
          {t("quant.tool6.where", { a: res.ddStart, b: res.ddEnd, n: res.count })}
        </p>
      ) : null}
      {res && underwater ? (
        <div style={{ marginTop: 12 }}>
          <div className="label">{t("quant.tool6.equityChart")}</div>
          <LineChart values={vals} height={180} stroke="#48c79a" fill="#48c79a22" yFmt={(v) => v.toFixed(0)} />
          <div className="label" style={{ marginTop: 10 }}>
            {t("quant.tool6.ddChart")}
          </div>
          <LineChart values={underwater} height={140} stroke="#ed7777" fill="#ed777722" yFmt={(v) => `${v.toFixed(1)}%`} zeroLine />
        </div>
      ) : null}
    </ToolCard>
  );
}

export default function Quant() {
  const { t } = useLanguage();
  return (
    <div className="container">
      <div className="page-head">
        <div className="eyebrow">WHC QUANT LAB</div>
        <h1>{t("quant.title")}</h1>
        <p>{t("quant.intro")}</p>
      </div>
      <ProbabilityLab />
      <div className="grid grid-2">
        <PositionTool />
        <ProbabilityTool />
        <MonteCarloTool />
        <KellyTool />
        <GoldSilverTool />
        <DrawdownTool />
      </div>
      <div className="notice">{t("quant.notice")}</div>
    </div>
  );
}
