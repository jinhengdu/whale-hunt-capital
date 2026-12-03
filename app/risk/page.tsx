"use client";

import { useEffect, useMemo, useState } from "react";
import { useLanguage, type DictKey } from "@/lib/i18n";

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

const SCENARIOS: { nameKey: DictKey; descKey: DictKey; drop: (w: Record<string, number>) => number }[] = [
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
  { nameKey: "risk.sc3.name", descKey: "risk.sc3.desc", drop: (w: Record<string, number>) => {
    const total = Object.values(w).reduce((a, b) => a + b, 0);
    return total > 0 ? 8 : 0;
  } },
  { nameKey: "risk.sc4.name", descKey: "risk.sc4.desc", drop: () => 0 },
  { nameKey: "risk.sc5.name", descKey: "risk.sc5.desc", drop: () => 0 },
];

export default function RiskPage() {
  const { t } = useLanguage();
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
      setError(t("risk.needSymbol"));
      return;
    }
    setRunning(true);
    setError("");
    try {
      const series = await Promise.all(
        syms.map(async (sym) => {
          const r = await fetch(`/api/klines?symbol=${sym}&interval=1d&limit=90`);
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
      setResult({
        totalReturn,
        volatility,
        maxDrawdown: maxDD * 100,
        endValue: values[values.length - 1],
        worstDay,
        days: n,
      });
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
          <p className="muted" style={{ fontSize: 12, marginTop: 10 }}>
            {t("risk.window", { n: result.days, w: result.worstDay.toFixed(2) })}
          </p>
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
              {SCENARIOS.map((s) => (
                <tr key={s.nameKey}>
                  <td>{t(s.nameKey)}</td>
                  <td className="muted">{t(s.descKey)}</td>
                  <td className={s.drop(normalized) > 0 ? "negative" : ""}>
                    {Object.keys(normalized).length === 0 ? "—" : `-${s.drop(normalized).toFixed(2)}%`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {Object.keys(normalized).length === 0 ? (
          <p className="muted" style={{ fontSize: 12 }}>{t("risk.needWeights")}</p>
        ) : null}
        <div className="notice">{t("risk.stressNote")}</div>
      </div>
    </div>
  );
}
