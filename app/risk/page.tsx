"use client";

import { useEffect, useMemo, useState } from "react";

// 风险管理：组合实验室（Binance 历史 K 线回测）+ 压力测试。
// 全部为历史模拟，不代表未来表现。
type CryptoItem = { symbol: string; base: string; price: number; changePercent: number; quoteVolume: number };

type BacktestResult = {
  totalReturn: number;
  volatility: number;
  maxDrawdown: number;
  endValue: number;
  worstDay: number;
  days: number;
};

const SCENARIOS = [
  { name: "BTC -20%", desc: "比特币单日下跌 20%，其他币按 0.8 相关性同向下跌 16%", drop: (w: Record<string, number>) => {
    let d = 0;
    for (const [sym, weight] of Object.entries(w)) {
      d += weight * (sym === "BTCUSDT" ? 0.2 : 0.16);
    }
    return d * 100;
  } },
  { name: "加密市场整体 -30%", desc: "全市场普跌 30%", drop: (w: Record<string, number>) => {
    let d = 0;
    for (const weight of Object.values(w)) d += weight * 0.3;
    return d * 100;
  } },
  { name: "美元走强（DXY +3%）", desc: "美元走强 historically 对加密资产形成压力，假设组合下跌 8%", drop: (w: Record<string, number>) => {
    const total = Object.values(w).reduce((a, b) => a + b, 0);
    return total > 0 ? 8 : 0;
  } },
  { name: "黄金 -10%", desc: "组合中无黄金敞口，本情景下跌 0%。如需覆盖贵金属敞口，请在组合中加入黄金相关标的。", drop: () => 0 },
  { name: "美股 -15%", desc: "组合中无美股敞口，本情景下跌 0%。科技股与加密资产的相关性在压力期会上升，实际联动可能高于 0。", drop: () => 0 },
];

export default function RiskPage() {
  const [top, setTop] = useState<CryptoItem[]>([]);
  const [weights, setWeights] = useState<Record<string, number>>({ BTCUSDT: 50, ETHUSDT: 30, SOLUSDT: 20 });
  const [result, setResult] = useState<BacktestResult | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/crypto")
      .then((r) => r.json())
      .then((d) => setTop(Array.isArray(d?.items) ? d.items.slice(0, 12) : []))
      .catch(() => setTop([]));
  }, []);

  const totalWeight = useMemo(() => Object.values(weights).reduce((a, b) => a + b, 0), [weights]);
  const normalized = useMemo(() => {
    if (totalWeight <= 0) return {};
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(weights)) out[k] = v / totalWeight;
    return out;
  }, [weights, totalWeight]);

  const toggleSymbol = (sym: string) => {
    setWeights((prev) => {
      const next = { ...prev };
      if (sym in next) delete next[sym];
      else next[sym] = 10;
      return next;
    });
    setResult(null);
  };

  const runBacktest = async () => {
    const syms = Object.keys(normalized);
    if (syms.length === 0) {
      setError("请至少选择一个标的");
      return;
    }
    setRunning(true);
    setError("");
    try {
      const series = await Promise.all(
        syms.map(async (sym) => {
          const r = await fetch(`https://api.binance.com/api/v3/klines?symbol=${sym}&interval=1d&limit=90`);
          if (!r.ok) throw new Error(sym);
          const rows = (await r.json()) as [number, string, string, string, string][];
          return { sym, closes: rows.map((k) => Number(k[4])) };
        }),
      );
      const n = Math.min(...series.map((s) => s.closes.length));
      if (n < 2) throw new Error("数据不足");
      const values = [100];
      for (let i = 1; i < n; i++) {
        let dayRet = 0;
        for (const s of series) {
          dayRet += normalized[s.sym] * (s.closes[i] / s.closes[i - 1] - 1);
        }
        values.push(values[values.length - 1] * (1 + dayRet));
      }
      const daily = values.slice(1).map((v, i) => v / values[i] - 1);
      const totalReturn = (values[values.length - 1] / 100 - 1) * 100;
      const mean = daily.reduce((a, b) => a + b, 0) / daily.length;
      const variance = daily.reduce((a, b) => a + (b - mean) * (b - mean), 0) / daily.length;
      const volatility = Math.sqrt(variance) * Math.sqrt(252) * 100;
      let peak = values[0];
      let maxDD = 0;
      for (const v of values) {
        if (v > peak) peak = v;
        const dd = (peak - v) / peak;
        if (dd > maxDD) maxDD = dd;
      }
      const worstDay = Math.min(...daily) * 100;
      setResult({
        totalReturn,
        volatility,
        maxDrawdown: maxDD * 100,
        endValue: values[values.length - 1],
        worstDay,
        days: n,
      });
    } catch {
      setError("回测数据暂不可用（Binance K 线接口）");
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="container">
      <div className="page-head">
        <div className="eyebrow">RISK MANAGEMENT</div>
        <h1>风险管理</h1>
        <p>
          以风险预算、回撤控制和压力测试约束交易决策。
          以下全部为历史模拟，不代表未来表现。
        </p>
      </div>

      <div className="section" style={{ paddingTop: 0 }}>
        <div className="section-head">
          <div>
            <div className="eyebrow">PORTFOLIO LAB</div>
            <h2>组合实验室</h2>
          </div>
          <span className="tag">BINANCE · 90 天日线</span>
        </div>
        <p className="muted" style={{ fontSize: 13, lineHeight: 1.8 }}>
          从成交额前 12 的 USDT 现货对中选择标的并设定权重（权重会自动归一化），
          用 Binance 过去 90 天日线做历史回测：收益、最大回撤、波动率。
        </p>
        <div className="grid grid-2" style={{ marginTop: 14 }}>
          {top.map((x) => {
            const selected = x.symbol in weights;
            return (
              <div key={x.symbol} className="card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                <label style={{ display: "flex", gap: 10, alignItems: "center", cursor: "pointer", fontSize: 14 }}>
                  <input type="checkbox" checked={selected} onChange={() => toggleSymbol(x.symbol)} />
                  {x.base} / USDT · ${x.price < 1 ? x.price.toFixed(4) : x.price.toLocaleString()}
                </label>
                {selected ? (
                  <span style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 13 }}>
                    权重
                    <input
                      className="input"
                      style={{ width: 70, margin: 0, padding: "6px 8px" }}
                      value={weights[x.symbol]}
                      onChange={(e) => setWeights((prev) => ({ ...prev, [x.symbol]: Number(e.target.value) || 0 }))}
                      inputMode="decimal"
                    />
                    %
                  </span>
                ) : null}
              </div>
            );
          })}
        </div>
        {top.length === 0 ? <p className="loading">正在加载标的列表…</p> : null}
        <div style={{ display: "flex", gap: 12, alignItems: "center", marginTop: 16, flexWrap: "wrap" }}>
          <button type="button" className="btn" onClick={runBacktest} disabled={running}>
            {running ? "回测中…" : "开始回测（90 天）"}
          </button>
          <span className="muted" style={{ fontSize: 13 }}>
            已选 {Object.keys(weights).length} 个标的 · 权重合计 {totalWeight}%
            {totalWeight > 0 && totalWeight !== 100 ? "（将自动归一化为 100%）" : ""}
          </span>
        </div>
        {error ? <p className="auth-error">{error}</p> : null}
        {result ? (
          <div className="grid grid-4" style={{ marginTop: 18 }}>
            <div className="card"><div className="metric-label">90 天总收益</div><div className={`metric-value ${result.totalReturn >= 0 ? "positive" : "negative"}`}>{result.totalReturn.toFixed(2)}%</div></div>
            <div className="card"><div className="metric-label">年化波动率</div><div className="metric-value">{result.volatility.toFixed(1)}%</div></div>
            <div className="card"><div className="metric-label">最大回撤</div><div className="metric-value negative">{result.maxDrawdown.toFixed(2)}%</div></div>
            <div className="card"><div className="metric-label">期末净值（100 起）</div><div className="metric-value">{result.endValue.toFixed(2)}</div></div>
          </div>
        ) : null}
        {result ? (
          <p className="muted" style={{ fontSize: 12, marginTop: 10 }}>
            回测区间：过去 {result.days} 个交易日 · 单日最差 {result.worstDay.toFixed(2)}% ·
            等权以外的权重已归一化 · 未计手续费与滑点 · 历史表现不代表未来表现
          </p>
        ) : null}
      </div>

      <div className="section">
        <div className="section-head">
          <div>
            <div className="eyebrow">STRESS TEST</div>
            <h2>压力测试</h2>
          </div>
        </div>
        <p className="muted" style={{ fontSize: 13, lineHeight: 1.8 }}>
          按当前组合权重，模拟各情景下的组合跌幅。情景为假设性冲击，不是对未来的预测。
        </p>
        <div style={{ overflowX: "auto", marginTop: 12 }}>
          <table className="table">
            <thead>
              <tr>
                <th>情景</th>
                <th>假设</th>
                <th>组合模拟跌幅</th>
              </tr>
            </thead>
            <tbody>
              {SCENARIOS.map((s) => (
                <tr key={s.name}>
                  <td>{s.name}</td>
                  <td className="muted">{s.desc}</td>
                  <td className={s.drop(normalized) > 0 ? "negative" : ""}>
                    {Object.keys(normalized).length === 0 ? "—" : `-${s.drop(normalized).toFixed(2)}%`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {Object.keys(normalized).length === 0 ? (
          <p className="muted" style={{ fontSize: 12 }}>请先在组合实验室选择标的与权重，压力测试将按当前权重计算。</p>
        ) : null}
        <div className="notice">
          压力测试为静态情景模拟：假设冲击一次性发生、相关性与历史一致，不考虑流动性枯竭、杠杆强平与极端跳空。
          真实压力期的相关性往往急剧上升，实际跌幅可能大于模拟值。本站内容仅供信息与教育用途，不构成投资建议。
        </div>
      </div>
    </div>
  );
}
