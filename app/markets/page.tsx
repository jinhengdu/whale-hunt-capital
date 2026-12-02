"use client";

import { useState } from "react";
import { MarketTicker } from "@/components/market-ticker";
import { BtcChart } from "@/components/btc-chart";
import {
  OverviewCards,
  FredSection,
  CryptoTable,
  UsStocksTable,
  AsharesSection,
  WatchlistSection,
  useWatchlist,
} from "@/components/market-sections";

// 市场行情：与数据终端对齐的完整市场板块。
// BTC/ETH 逐秒实时行情由 MarketTicker（Binance WebSocket + 2 秒轮询后备 + 5 分钟快照对账）负责；
// 其余板块均为服务端快速轮询（15–30 秒），如实标注延迟。
const CATS = [
  { id: "all", label: "全部" },
  { id: "overview", label: "贵金属·指数" },
  { id: "fred", label: "美债" },
  { id: "crypto", label: "Crypto" },
  { id: "ashares", label: "A股" },
  { id: "usstocks", label: "科技股" },
] as const;

type Cat = (typeof CATS)[number]["id"];

export default function Markets() {
  const [cat, setCat] = useState<Cat>("all");
  const watch = useWatchlist();
  const show = (id: Cat) => cat === "all" || cat === id;
  return (
    <div className="container">
      <div className="page-head">
        <div className="eyebrow">WHC MARKET INTELLIGENCE</div>
        <h1>市场行情</h1>
        <p>
          加密资产由 Binance 逐秒推送；贵金属、美元指数、美股指数、美股科技股与 A
          股为服务端快速轮询；美债与宏观数据来自 FRED 日频官方数据。
        </p>
      </div>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 24 }}>
        {CATS.map((c) => (
          <button
            key={c.id}
            type="button"
            className={`auth-tab${cat === c.id ? " active" : ""}`}
            onClick={() => setCat(c.id)}
          >
            {c.label}
          </button>
        ))}
      </div>

      <div className="section" style={{ paddingTop: 0 }}>
        <div className="section-head">
          <div>
            <div className="eyebrow">MY WATCHLIST</div>
            <h2>我的自选</h2>
          </div>
        </div>
        <WatchlistSection watch={watch} />
      </div>

      {show("overview") ? (
        <div className="section" id="overview">
          <div className="section-head">
            <div>
              <div className="eyebrow">METALS & INDICES</div>
              <h2>贵金属 · 指数</h2>
            </div>
            <span className="tag">YAHOO · 30S</span>
          </div>
          <OverviewCards />
        </div>
      ) : null}

      {show("fred") ? (
        <div className="section" id="fred">
          <div className="section-head">
            <div>
              <div className="eyebrow">US TREASURIES</div>
              <h2>美债收益率</h2>
            </div>
            <span className="tag">FRED · 日频</span>
          </div>
          <FredSection seriesIds={["DGS2", "DGS10", "DGS30"]} />
        </div>
      ) : null}

      {show("crypto") ? (
        <div className="section" id="crypto">
          <div className="section-head">
            <div>
              <div className="eyebrow">CRYPTO SPOT</div>
              <h2>加密资产</h2>
            </div>
            <span className="tag">BINANCE · WEBSOCKET 1S</span>
          </div>
          <MarketTicker />
          <div className="notice">
            当前为 Binance WebSocket 推送的逐笔实时行情（每秒更新）。WebSocket
            不可用时自动回落到 2 秒轮询；此外每 5 分钟自动拉取一次最新快照对账，保证数据不陈旧。
          </div>
          <h3 style={{ margin: "26px 0 12px", fontSize: 17 }}>BTC / ETH K 线</h3>
          <BtcChart />
          <h3 style={{ margin: "30px 0 12px", fontSize: 17 }}>Crypto 全市场</h3>
          <CryptoTable watch={watch} />
        </div>
      ) : null}

      {show("ashares") ? (
        <div className="section" id="ashares">
          <div className="section-head">
            <div>
              <div className="eyebrow">A SHARES</div>
              <h2>A 股</h2>
            </div>
            <span className="tag">新浪 · 20S</span>
          </div>
          <AsharesSection watch={watch} />
        </div>
      ) : null}

      {show("usstocks") ? (
        <div className="section" id="usstocks">
          <div className="section-head">
            <div>
              <div className="eyebrow">US TECH STOCKS</div>
              <h2>美股科技股</h2>
            </div>
            <span className="tag">TRADINGVIEW · 20S</span>
          </div>
          <UsStocksTable watch={watch} />
        </div>
      ) : null}
    </div>
  );
}
