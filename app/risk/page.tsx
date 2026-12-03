"use client";

import { useEffect, useMemo, useState } from "react";
import { useLanguage, type DictKey } from "@/lib/i18n";
import { LineChart } from "@/components/mini-chart";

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
  // 与回测同一批日收益算出的风险指标：95% 日 VaR / CVaR 以正数表示损失幅度，
  // 夏普比率无风险利率 rf=0、年化用 √365（加密 7×24 交易，与波动率同口径）。
  var95: number;
  cvar95: number;
  sharpe: number;
  // 图表与协方差矩阵用：净值序列、对应日期、回测同一批日收益的协方差矩阵
  //（总体协方差 ÷n，日收益化为 % 后算，单位 %²；dailyVol 为对角线平方根）。
  values: number[];
  dates: string[];
  cov: { symbols: string[]; matrix: number[][]; dailyVol: number[] } | null;
};

// 总体协方差矩阵（÷n）：rets 为各标的日收益序列（单位自定，矩阵单位为该单位的平方）。
// 与页面波动率同一口径（总体方差 ÷n），对称阵，对角线为各标的方差。
function covMatrix(rets: number[][]): number[][] {
  const m = rets.length;
  if (m === 0) return [];
  const n = rets[0].length;
  const means = rets.map((r) => r.reduce((a, b) => a + b, 0) / n);
  return rets.map((r, i) =>
    rets.map((_, j) => {
      let s = 0;
      for (let k = 0; k < n; k++) s += (r[k] - means[i]) * (rets[j][k] - means[j]);
      return s / n;
    }),
  );
}

// 压力测试的因子敏感度：组合日收益对因子日收益的 OLS 回归斜率 β。
// 因子历史取 /api/history（Yahoo 日线：美元指数 DXY / 黄金 GC=F / 标普 500）。
// 组合 7×24 交易、因子周末休市，回归按因子交易日对齐：组合收益取同一
// 起止日期区间的收益（周末为 3 日收益），休市日不进入样本。
type FactorKey = "dxy" | "gold" | "sp500";
type FactorBeta = { beta: number; corr: number; n: number };
type Betas = Partial<Record<FactorKey, FactorBeta>>;
type HistCache = {
  dates: string[]; // 组合各标的共有的交易日（升序）
  closes: Record<string, number[]>; // 与 dates 对齐的各标的收盘价
  factors: Partial<Record<FactorKey, { date: string; close: number }[]>>;
};

const FACTOR_SLUGS: { key: FactorKey; slug: string }[] = [
  { key: "dxy", slug: "dxy" },
  { key: "gold", slug: "gold" },
  { key: "sp500", slug: "sp500" },
];

// 单因子 OLS 回归（带截距）：y = α + βx。样本不足或因子无波动时返回 null。
function olsBeta(xs: number[], ys: number[]): FactorBeta | null {
  const n = xs.length;
  if (n < 20) return null;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx;
    const dy = ys[i] - my;
    sxy += dx * dy;
    sxx += dx * dx;
    syy += dy * dy;
  }
  if (sxx === 0 || syy === 0) return null;
  return { beta: sxy / sxx, corr: sxy / Math.sqrt(sxx * syy), n };
}

// drop 返回组合模拟跌幅（正数 = 跌，负数 = 涨）；null = 无法计算，页面显示 —。
const SCENARIOS: { nameKey: DictKey; descKey: DictKey; drop: (w: Record<string, number>, betas: Betas | null) => number | null }[] = [
  { nameKey: "risk.sc1.name", descKey: "risk.sc1.desc", drop: (w: Record<string, number>) => {
    let d = 0;
    for (const [sym, weight] of Object.entries(w)) {
      d += weight * (sym === "BTCUSDT" ? 0.2 : 0.16);
    }
    return d * 100;
  } },
  { nameKey: "risk.sc2.name", descKey: "risk.sc2.desc", drop: (w: Record<string, number>) => {
    let d = 0;
    for (const weight of Object.values(w)) d += weight * 0.3;
    return d * 100;
  } },
  // sc3–sc5：冲击响应按近 90 天日收益回归的因子 β 估算，不再写死。
  // DXY +3%：组合收益 = β_DXY × 3%，跌幅 = -β_DXY × 3%。
  { nameKey: "risk.sc3.name", descKey: "risk.sc3.desc", drop: (_w: Record<string, number>, betas: Betas | null) => {
    const b = betas?.dxy;
    return b ? -b.beta * 0.03 * 100 : null;
  } },
  // 黄金 -10%：组合收益 = β_黄金 × (-10%)，跌幅 = β_黄金 × 10%。
  // 组合本身无黄金持仓，联动来自历史相关性。
  { nameKey: "risk.sc4.name", descKey: "risk.sc4.desc", drop: (_w: Record<string, number>, betas: Betas | null) => {
    const b = betas?.gold;
    return b ? b.beta * 0.1 * 100 : null;
  } },
  // 美股 -15%（以标普 500 为代表）：组合收益 = β_标普 × (-15%)，跌幅 = β_标普 × 15%。
  // 组合本身无美股持仓，联动来自历史相关性。
  { nameKey: "risk.sc5.name", descKey: "risk.sc5.desc", drop: (_w: Record<string, number>, betas: Betas | null) => {
    const b = betas?.sp500;
    return b ? b.beta * 0.15 * 100 : null;
  } },
];

export default function RiskPage() {
  const { t } = useLanguage();
  const [top, setTop] = useState<CryptoItem[]>([]);
  const [weights, setWeights] = useState<Record<string, number>>({ BTCUSDT: 50, ETHUSDT: 30, SOLUSDT: 20 });
  const [result, setResult] = useState<BacktestResult | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");
  // 回测时缓存的 K 线 + 因子历史：换权重不换标的时 β 自动重算，换标的后需重新运行回测。
  const [histCache, setHistCache] = useState<HistCache | null>(null);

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

  // 因子 β：按当前权重从缓存的 K 线 + 因子历史重算（OLS 回归，见文件头注释）。
  // 未运行回测、或组合标的换了（新标的无缓存历史）时为 null，对应情景显示 —。
  const betas: Betas | null = useMemo(() => {
    if (!histCache) return null;
    const syms = Object.keys(normalized);
    if (syms.length === 0) return null;
    if (syms.some((s) => !(s in histCache.closes))) return null;
    const values = [100];
    for (let i = 1; i < histCache.dates.length; i++) {
      let dayRet = 0;
      for (const s of syms) {
        dayRet += normalized[s] * (histCache.closes[s][i] / histCache.closes[s][i - 1] - 1);
      }
      values.push(values[values.length - 1] * (1 + dayRet));
    }
    const port = new Map(histCache.dates.map((d, i) => [d, values[i]]));
    const out: Betas = {};
    (Object.keys(histCache.factors) as FactorKey[]).forEach((key) => {
      const bars = histCache.factors[key];
      if (!bars || bars.length < 2) return;
      const xs: number[] = [];
      const ys: number[] = [];
      for (let j = 1; j < bars.length; j++) {
        const p0 = port.get(bars[j - 1].date);
        const p1 = port.get(bars[j].date);
        if (p0 === undefined || p1 === undefined) continue;
        xs.push(bars[j].close / bars[j - 1].close - 1);
        ys.push(p1 / p0 - 1);
      }
      const b = olsBeta(xs, ys);
      if (b) out[key] = b;
    });
    return out;
  }, [histCache, normalized]);

  // 因子 β 展示：-0.16 (r=-0.02)，缺失时为 —。
  const betaText = (b: FactorBeta | undefined) =>
    b ? `${b.beta.toFixed(2)} (r=${b.corr.toFixed(2)})` : "—";
  const betaNs = (["dxy", "gold", "sp500"] as FactorKey[])
    .map((k) => betas?.[k]?.n)
    .filter((n): n is number => typeof n === "number");
  const betaN = betaNs.length > 0 ? Math.min(...betaNs) : 0;

  // 回撤曲线（水下曲线）：相对前期高点的回撤，负数表示，0 为新高；与最大回撤同一口径。
  const drawdowns = useMemo(() => {
    if (!result) return null;
    let peak = result.values[0];
    return result.values.map((v) => {
      if (v > peak) peak = v;
      return -((peak - v) / peak) * 100;
    });
  }, [result]);

  // 波动率口径差异：本次日收益个数 n_ret = days - 1；样本方差 ÷(n-1) 相对总体方差 ÷n，
  // 年化波动率高出 (√(n_ret/(n_ret-1)) - 1)。n_ret ≤ 1 时样本方差无定义，显示 —。
  const volNotePct =
    result && result.days > 2
      ? ((Math.sqrt((result.days - 1) / (result.days - 2)) - 1) * 100).toFixed(2)
      : null;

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
      setError(t("risk.needSymbol"));
      return;
    }
    setRunning(true);
    setError("");
    // 因子历史与 K 线并行拉取；因子接口失败不影响回测结果，该因子只记为缺失。
    const factorPromise = Promise.all(
      FACTOR_SLUGS.map(async ({ key, slug }) => {
        try {
          const r = await fetch(`/api/history?slug=${slug}&range=3mo`);
          if (!r.ok) return { key, bars: null as { date: string; close: number }[] | null };
          const d = await r.json();
          const bars = Array.isArray(d?.bars)
            ? (d.bars as { date: string; close: number }[])
                .filter((b) => typeof b?.date === "string" && Number.isFinite(Number(b?.close)))
                .map((b) => ({ date: b.date, close: Number(b.close) }))
            : [];
          return { key, bars: bars.length > 0 ? bars : null };
        } catch {
          return { key, bars: null as { date: string; close: number }[] | null };
        }
      }),
    );
    try {
      const series = await Promise.all(
        syms.map(async (sym) => {
          const r = await fetch(`/api/klines?symbol=${sym}&interval=1d&limit=90`);
          if (!r.ok) throw new Error(sym);
          const rows = (await r.json()) as [number, string, string, string, string][];
          return {
            sym,
            closes: rows.map((k) => Number(k[4])),
            dates: rows.map((k) => new Date(Number(k[0])).toISOString().slice(0, 10)),
          };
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
      // 加密资产 7×24 交易，年化用 √365（不是股市的 √252）；用 √252 会系统性低估约 17%。
      const volatility = Math.sqrt(variance) * Math.sqrt(365) * 100;
      let peak = values[0];
      let maxDD = 0;
      for (const v of values) {
        if (v > peak) peak = v;
        const dd = (peak - v) / peak;
        if (dd > maxDD) maxDD = dd;
      }
      const worstDay = Math.min(...daily) * 100;
      // 95% 日 VaR / CVaR（历史法）：日收益升序，第 5% 分位（经验分位，
      // 索引 ceil(0.05·n)-1）为 VaR 阈值；CVaR 为差于该阈值的收益均值，
      // 均以正数表示损失幅度。夏普比率：日均收益 ÷ 日波动率 × √365，
      // 无风险利率 rf=0；波动率与年化波动率同口径（总体方差 ÷n）。
      const sorted = [...daily].sort((a, b) => a - b);
      const varIdx = Math.max(0, Math.ceil(0.05 * sorted.length) - 1);
      const varThreshold = sorted[varIdx];
      const tail = sorted.filter((r) => r <= varThreshold);
      const var95 = -varThreshold * 100;
      const cvar95 = -(tail.reduce((a, b) => a + b, 0) / tail.length) * 100;
      const sharpe = variance > 0 ? (mean / Math.sqrt(variance)) * Math.sqrt(365) : 0;
      // 协方差矩阵：回测同一批日收益（各标的前 n 根收盘价），总体协方差 ÷n，
      // 日收益先化为 % 再算，矩阵单位 %²；对角线平方根即各标的日波动率（%）。
      let cov: BacktestResult["cov"] = null;
      try {
        const retsPct = series.map((s) => {
          const arr: number[] = [];
          for (let i = 1; i < n; i++) arr.push((s.closes[i] / s.closes[i - 1] - 1) * 100);
          return arr;
        });
        const matrix = covMatrix(retsPct);
        const dailyVol = matrix.map((row, i) => Math.sqrt(Math.max(0, row[i])));
        cov = { symbols: series.map((s) => s.sym), matrix, dailyVol };
      } catch {
        cov = null;
      }
      setResult({
        totalReturn,
        volatility,
        maxDrawdown: maxDD * 100,
        endValue: values[values.length - 1],
        worstDay,
        days: n,
        var95,
        cvar95,
        sharpe,
        values,
        dates: series[0].dates.slice(0, n),
        cov,
      });
      // 压力测试因子 β 的缓存：各标的共有的交易日 + 对齐的收盘价 + 因子历史。
      // 回测本身已完成，这里失败不影响回测结果。
      try {
        const factorResults = await factorPromise;
        const dateSets = series.map((s) => new Set(s.dates));
        const common = series[0].dates.filter((d) => dateSets.every((set) => set.has(d))).sort();
        const closes: Record<string, number[]> = {};
        for (const s of series) {
          const m = new Map(s.dates.map((d, i) => [d, s.closes[i]]));
          closes[s.sym] = common.map((d) => m.get(d) as number);
        }
        const factors: HistCache["factors"] = {};
        for (const { key, bars } of factorResults) {
          if (bars) factors[key] = bars;
        }
        if (common.length >= 20) setHistCache({ dates: common, closes, factors });
      } catch {
        // 因子缓存失败不影响回测结果，对应情景显示 —
      }
    } catch {
      setError(t("risk.dataError"));
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="container">
      <div className="page-head">
        <div className="eyebrow">RISK MANAGEMENT</div>
        <h1>{t("risk.title")}</h1>
        <p>{t("risk.intro")}</p>
      </div>

      <div className="section" style={{ paddingTop: 0 }}>
        <div className="section-head">
          <div>
            <div className="eyebrow">PORTFOLIO LAB</div>
            <h2>{t("risk.lab")}</h2>
          </div>
          <span className="tag">{t("tag.binance90d")}</span>
        </div>
        <p className="muted" style={{ fontSize: 13, lineHeight: 1.8 }}>
          {t("risk.labIntro")}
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
                    {t("risk.weight")}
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
        {top.length === 0 ? <p className="loading">{t("risk.loadingSymbols")}</p> : null}
        <div style={{ display: "flex", gap: 12, alignItems: "center", marginTop: 16, flexWrap: "wrap" }}>
          <button type="button" className="btn" onClick={runBacktest} disabled={running}>
            {running ? t("risk.running") : t("risk.run")}
          </button>
          <span className="muted" style={{ fontSize: 13 }}>
            {t("risk.selected", { n: Object.keys(weights).length, w: totalWeight })}
            {totalWeight > 0 && totalWeight !== 100 ? t("risk.normalize") : ""}
          </span>
        </div>
        {error ? <p className="auth-error">{error}</p> : null}
        {result ? (
          <div className="grid grid-4" style={{ marginTop: 18 }}>
            <div className="card"><div className="metric-label">{t("risk.totalReturn")}</div><div className={`metric-value ${result.totalReturn >= 0 ? "positive" : "negative"}`}>{result.totalReturn.toFixed(2)}%</div></div>
            <div className="card"><div className="metric-label">{t("risk.volatility")}</div><div className="metric-value">{result.volatility.toFixed(1)}%</div></div>
            <div className="card"><div className="metric-label">{t("risk.maxDD")}</div><div className="metric-value negative">{result.maxDrawdown.toFixed(2)}%</div></div>
            <div className="card"><div className="metric-label">{t("risk.endValue")}</div><div className="metric-value">{result.endValue.toFixed(2)}</div></div>
          </div>
        ) : null}
        {result ? (
          <div className="grid grid-3" style={{ marginTop: 14 }}>
            <div className="card"><div className="metric-label">{t("risk.var95")}</div><div className="metric-value negative">{result.var95.toFixed(2)}%</div></div>
            <div className="card"><div className="metric-label">{t("risk.cvar95")}</div><div className="metric-value negative">{result.cvar95.toFixed(2)}%</div></div>
            <div className="card"><div className="metric-label">{t("risk.sharpe")}</div><div className={`metric-value ${result.sharpe >= 0 ? "positive" : "negative"}`}>{result.sharpe.toFixed(2)}</div></div>
          </div>
        ) : null}
        {result ? (
          <p className="muted" style={{ fontSize: 12, marginTop: 10, lineHeight: 1.8 }}>
            {t("risk.metricsNote")}
          </p>
        ) : null}
        {result && volNotePct !== null ? (
          <p className="muted" style={{ fontSize: 12, marginTop: 10, lineHeight: 1.8 }}>
            {t("risk.volNote", { n: result.days - 1, pct: volNotePct })}
          </p>
        ) : null}
        {result ? (
          <p className="muted" style={{ fontSize: 12, marginTop: 10 }}>
            {t("risk.window", { n: result.days, w: result.worstDay.toFixed(2) })}
          </p>
        ) : null}
        {result ? (
          <p className="muted" style={{ fontSize: 12, marginTop: 10, lineHeight: 1.8 }}>
            {t("risk.rebalanceNote")}
          </p>
        ) : null}
        {result && result.values.length > 1 ? (
          <div style={{ marginTop: 18 }}>
            <div className="label">{t("risk.equityChart")}</div>
            <LineChart
              values={result.values}
              height={200}
              stroke="#48c79a"
              fill="#48c79a22"
              yFmt={(v) => v.toFixed(0)}
              xLabels={[result.dates[0], result.dates[result.dates.length - 1]]}
            />
            {drawdowns ? (
              <>
                <div className="label" style={{ marginTop: 10 }}>
                  {t("risk.drawdownChart")}
                </div>
                <LineChart
                  values={drawdowns}
                  height={140}
                  stroke="#ed7777"
                  fill="#ed777722"
                  yFmt={(v) => `${v.toFixed(1)}%`}
                  zeroLine
                />
              </>
            ) : null}
          </div>
        ) : null}
        {result && result.cov ? (
          <div style={{ marginTop: 18 }}>
            <div className="label">{t("risk.covTitle")}</div>
            <div style={{ overflowX: "auto", marginTop: 8 }}>
              <table className="table">
                <thead>
                  <tr>
                    <th></th>
                    {result.cov.symbols.map((s) => (
                      <th key={s}>{s.replace("USDT", "")}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {result.cov.symbols.map((rowSym, i) => (
                    <tr key={rowSym}>
                      <td>{rowSym.replace("USDT", "")}</td>
                      {result.cov!.matrix[i].map((v, j) => (
                        <td key={j} style={i === j ? { fontWeight: 700 } : undefined}>
                          {v.toFixed(2)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="muted" style={{ fontSize: 12, marginTop: 8, lineHeight: 1.8 }}>
              {t("risk.covNote", {
                vols: result.cov.symbols.map((s, i) => `${s.replace("USDT", "")} ${result.cov!.dailyVol[i].toFixed(2)}%`).join("、"),
              })}
            </p>
          </div>
        ) : null}
      </div>

      <div className="section">
        <div className="section-head">
          <div>
            <div className="eyebrow">STRESS TEST</div>
            <h2>{t("risk.stress")}</h2>
          </div>
        </div>
        <p className="muted" style={{ fontSize: 13, lineHeight: 1.8 }}>
          {t("risk.stressIntro")}
        </p>
        <div style={{ overflowX: "auto", marginTop: 12 }}>
          <table className="table">
            <thead>
              <tr>
                <th>{t("risk.thScenario")}</th>
                <th>{t("risk.thAssumption")}</th>
                <th>{t("risk.thLoss")}</th>
              </tr>
            </thead>
            <tbody>
              {SCENARIOS.map((s) => {
                const hasWeights = Object.keys(normalized).length > 0;
                const v = hasWeights ? s.drop(normalized, betas) : null;
                return (
                  <tr key={s.nameKey}>
                    <td>{t(s.nameKey)}</td>
                    <td className="muted">{t(s.descKey)}</td>
                    <td className={v !== null && v > 0 ? "negative" : v !== null && v < 0 ? "positive" : ""}>
                      {v === null ? "—" : v > 0 ? `-${v.toFixed(2)}%` : v < 0 ? `+${(-v).toFixed(2)}%` : "0.00%"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {Object.keys(normalized).length === 0 ? (
          <p className="muted" style={{ fontSize: 12 }}>{t("risk.needWeights")}</p>
        ) : null}
        {betas === null ? (
          <p className="muted" style={{ fontSize: 12 }}>{t("risk.stressNeedBacktest")}</p>
        ) : betaNs.length === 0 ? (
          <p className="muted" style={{ fontSize: 12 }}>{t("risk.stressNoFactor")}</p>
        ) : (
          <p className="muted" style={{ fontSize: 12 }}>
            {t("risk.stressBetas", {
              dxy: betaText(betas.dxy),
              gold: betaText(betas.gold),
              spx: betaText(betas.sp500),
              n: betaN,
            })}
          </p>
        )}
        <div className="notice">{t("risk.stressNote")}</div>
      </div>
    </div>
  );
}
