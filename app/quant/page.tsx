"use client";

import { useMemo, useState } from "react";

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

// 1. 仓位与风险计算器（原有，保留）
function PositionTool() {
  const [capital, setCapital] = useState("10000");
  const [risk, setRisk] = useState("1");
  const [entry, setEntry] = useState("100");
  const [stop, setStop] = useState("98");
  const c = Number(capital) || 0;
  const r = Number(risk) || 0;
  const e = Number(entry) || 0;
  const s = Number(stop) || 0;
  const riskCash = (c * r) / 100;
  const qty = e > s && s > 0 ? riskCash / (e - s) : 0;
  return (
    <ToolCard tag="POSITION SIZING" title="仓位与风险计算器" note="未计手续费、滑点、最小下单单位及杠杆约束。">
      <Num label="账户资金（USDT）" value={capital} setValue={setCapital} />
      <Num label="单笔风险比例（%）" value={risk} setValue={setRisk} />
      <Num label="计划入场价格" value={entry} setValue={setEntry} />
      <Num label="止损价格" value={stop} setValue={setStop} />
      <div className="grid grid-2">
        <div><div className="label">计划最大亏损</div><div className="result">{riskCash.toFixed(2)}</div></div>
        <div><div className="label">理论数量</div><div className="result">{qty.toFixed(5)}</div></div>
      </div>
    </ToolCard>
  );
}

// 2. 概率计算器：二项分布——n 次独立试验中至少 k 次成功的概率
function ProbabilityTool() {
  const [n, setN] = useState("10");
  const [k, setK] = useState("6");
  const [p, setP] = useState("50");
  const res = useMemo(() => {
    const nn = Math.max(0, Math.min(100, Math.floor(Number(n) || 0)));
    const kk = Math.max(0, Math.min(nn, Math.floor(Number(k) || 0)));
    const pp = Math.max(0, Math.min(100, Number(p) || 0)) / 100;
    const comb = (a: number, b: number) => {
      let r = 1;
      for (let i = 0; i < b; i++) r = (r * (a - i)) / (i + 1);
      return r;
    };
    let atLeast = 0;
    let exactly = 0;
    for (let i = 0; i <= nn; i++) {
      const term = comb(nn, i) * Math.pow(pp, i) * Math.pow(1 - pp, nn - i);
      if (i >= kk) atLeast += term;
      if (i === kk) exactly = term;
    }
    return { atLeast: atLeast * 100, exactly: exactly * 100, ev: nn * pp };
  }, [n, k, p]);
  return (
    <ToolCard
      tag="PROBABILITY"
      title="概率计算器（二项分布）"
      note="示例：单次胜率 50% 时，10 次交易中至少赢 6 次的概率。假设每次试验独立且概率不变——真实交易中胜率并不恒定。"
    >
      <Num label="试验次数 n（例：10 次交易）" value={n} setValue={setN} />
      <Num label="至少成功 k 次" value={k} setValue={setK} />
      <Num label="单次成功概率 p（%）" value={p} setValue={setP} />
      <div className="grid grid-2">
        <div><div className="label">至少 k 次成功的概率</div><div className="result">{res.atLeast.toFixed(1)}%</div></div>
        <div><div className="label">恰好 k 次的概率</div><div className="result">{res.exactly.toFixed(1)}%</div></div>
      </div>
      <p className="muted">期望成功次数：{res.ev.toFixed(1)} 次</p>
    </ToolCard>
  );
}

// 3. 蒙特卡洛模拟器：2000 条路径
function MonteCarloTool() {
  const [start, setStart] = useState("100");
  const [mu, setMu] = useState("8");
  const [sigma, setSigma] = useState("30");
  const [days, setDays] = useState("252");
  const res = useMemo(() => {
    const s0 = Number(start) || 100;
    const m = (Number(mu) || 0) / 100 / 252;
    const v = (Number(sigma) || 0) / 100 / Math.sqrt(252);
    const T = Math.max(1, Math.min(1260, Math.floor(Number(days) || 252)));
    const N = 2000;
    const finals: number[] = [];
    let minFinal = Infinity;
    let maxFinal = -Infinity;
    for (let i = 0; i < N; i++) {
      let price = s0;
      for (let t = 0; t < T; t++) {
        const u1 = Math.random() || 1e-9;
        const u2 = Math.random();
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
    };
  }, [start, mu, sigma, days]);
  return (
    <ToolCard
      tag="MONTE CARLO"
      title="蒙特卡洛模拟器（2000 条路径）"
      note="假设价格服从几何布朗运动（对数正态、波动率恒定），仅用于理解分布形态，不代表真实策略表现。每次点击重新模拟，结果会变化。"
    >
      <Num label="起始价格" value={start} setValue={setStart} />
      <Num label="年化预期收益率（%）" value={mu} setValue={setMu} />
      <Num label="年化波动率（%）" value={sigma} setValue={setSigma} />
      <Num label="模拟天数（252 = 一年）" value={days} setValue={setDays} />
      <div className="grid grid-2">
        <div><div className="label">5% 分位（悲观）</div><div className="result">{res.p5.toFixed(2)}</div></div>
        <div><div className="label">中位数</div><div className="result">{res.p50.toFixed(2)}</div></div>
        <div><div className="label">95% 分位（乐观）</div><div className="result">{res.p95.toFixed(2)}</div></div>
        <div><div className="label">期末低于起点的概率</div><div className="result">{res.below.toFixed(1)}%</div></div>
      </div>
      <p className="muted">2000 条路径的期末极值：{res.min.toFixed(2)} ～ {res.max.toFixed(2)}</p>
    </ToolCard>
  );
}

// 4. 凯利公式计算器
function KellyTool() {
  const [winRate, setWinRate] = useState("55");
  const [winLoss, setWinLoss] = useState("1.5");
  const res = useMemo(() => {
    const p = Math.max(0, Math.min(100, Number(winRate) || 0)) / 100;
    const b = Number(winLoss) || 0;
    const f = b > 0 ? p - (1 - p) / b : 0;
    return { full: f * 100, half: (f / 2) * 100, quarter: (f / 4) * 100 };
  }, [winRate, winLoss]);
  return (
    <ToolCard
      tag="KELLY CRITERION"
      title="凯利公式计算器"
      note="凯利比例是长期复利增长最优的理论仓位，但对胜率与盈亏比的估计误差极度敏感。实务中通常只取其 1/4–1/2，并设硬上限。"
    >
      <Num label="胜率（%）" value={winRate} setValue={setWinRate} />
      <Num label="盈亏比（平均盈利 ÷ 平均亏损）" value={winLoss} setValue={setWinLoss} />
      <div className="grid grid-2">
        <div><div className="label">凯利比例（全额）</div><div className="result">{res.full.toFixed(1)}%</div></div>
        <div><div className="label">半凯利（1/2）</div><div className="result">{res.half.toFixed(1)}%</div></div>
      </div>
      <p className="muted">
        四分之一凯利：{res.quarter.toFixed(1)}%{res.full <= 0 ? " · 凯利比例 ≤ 0 说明该策略在当前参数下没有正期望，不应下注。" : ""}
      </p>
    </ToolCard>
  );
}

// 5. 黄金白银比计算器
function GoldSilverTool() {
  const [gold, setGold] = useState("3650");
  const [silver, setSilver] = useState("44");
  const ratio = useMemo(() => {
    const g = Number(gold) || 0;
    const s = Number(silver) || 0;
    return s > 0 ? g / s : 0;
  }, [gold, silver]);
  const verdict =
    ratio === 0 ? "请输入金银价格" : ratio > 90 ? "比值偏高：历史上金银比高位常对应白银相对低估（不构成建议）" : ratio < 60 ? "比值偏低：历史上金银比低位常对应白银相对强势（不构成建议）" : "比值处于历史中段区间";
  return (
    <ToolCard
      tag="GOLD / SILVER"
      title="黄金白银比计算器"
      note="金银比 = 金价 ÷ 银价。历史区间大致在 30–100 之间波动；比值本身不预测方向，只描述相对位置。"
    >
      <Num label="黄金价格（美元/盎司）" value={gold} setValue={setGold} />
      <Num label="白银价格（美元/盎司）" value={silver} setValue={setSilver} />
      <div className="label">金银比</div>
      <div className="result">{ratio ? ratio.toFixed(2) : "—"}</div>
      <p className="muted">{verdict}</p>
    </ToolCard>
  );
}

// 6. 回撤分析器：输入一串净值，算最大回撤与恢复
function DrawdownTool() {
  const [text, setText] = useState("100, 105, 102, 110, 98, 95, 108, 115, 104, 120");
  const res = useMemo(() => {
    const vals = text
      .split(/[,，\s]+/)
      .map((x) => Number(x))
      .filter((x) => Number.isFinite(x) && x > 0);
    if (vals.length < 2) return null;
    let peak = vals[0];
    let peakIdx = 0;
    let maxDD = 0;
    let ddStart = 0;
    let ddEnd = 0;
    let curPeak = vals[0];
    let curPeakIdx = 0;
    for (let i = 1; i < vals.length; i++) {
      if (vals[i] > curPeak) {
        curPeak = vals[i];
        curPeakIdx = i;
      }
      const dd = (curPeak - vals[i]) / curPeak;
      if (dd > maxDD) {
        maxDD = dd;
        ddStart = curPeakIdx;
        ddEnd = i;
      }
    }
    peak = vals[0];
    peakIdx = 0;
    void peak;
    void peakIdx;
    const total = (vals[vals.length - 1] / vals[0] - 1) * 100;
    return { maxDD: maxDD * 100, ddStart: ddStart + 1, ddEnd: ddEnd + 1, total, count: vals.length };
  }, [text]);
  return (
    <ToolCard
      tag="DRAWDOWN"
      title="回撤分析器"
      note="示例净值序列用逗号分隔。最大回撤衡量从前期高点到随后低点的最大跌幅，是风险管理的核心指标。"
    >
      <label className="label">净值序列（逗号分隔）</label>
      <input className="input" value={text} onChange={(e) => setText(e.target.value)} />
      {res ? (
        <div className="grid grid-2">
          <div><div className="label">最大回撤</div><div className="result">{res.maxDD.toFixed(2)}%</div></div>
          <div><div className="label">区间总收益</div><div className="result">{res.total.toFixed(2)}%</div></div>
        </div>
      ) : (
        <p className="loading">请输入至少 2 个有效净值</p>
      )}
      {res ? (
        <p className="muted">
          最大回撤发生在第 {res.ddStart} 个点的高点到第 {res.ddEnd} 个点的低点之间（共 {res.count} 个点）。
        </p>
      ) : null}
    </ToolCard>
  );
}

export default function Quant() {
  return (
    <div className="container">
      <div className="page-head">
        <div className="eyebrow">WHC QUANT LAB</div>
        <h1>量化研究</h1>
        <p>将概率、统计与风险管理转化为可检验的分析工具。全部计算均在浏览器本地完成，不上传数据。</p>
      </div>
      <div className="grid grid-2">
        <PositionTool />
        <ProbabilityTool />
        <MonteCarloTool />
        <KellyTool />
        <GoldSilverTool />
        <DrawdownTool />
      </div>
      <div className="notice">
        计算器结果是基于输入参数的数学估算，不代表策略收益预测或交易建议。
        蒙特卡洛模拟假设价格服从几何布朗运动，真实市场存在肥尾、跳空与波动率聚集，模拟结果会低估极端风险。
      </div>
    </div>
  );
}
