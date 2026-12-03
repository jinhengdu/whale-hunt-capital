"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { MarketTicker } from "@/components/market-ticker";
// 性能：lightweight-charts 很重（~60KB），用 dynamic import 拆成独立 chunk，
// 只在市场页真正渲染 K 线时才下载；首页预取 /markets 时不再顺带下载图表库。
const BtcChart = dynamic(() => import("@/components/btc-chart").then((m) => m.BtcChart), {
  ssr: false,
  loading: () => <p className="loading">Loading chart…</p>,
});
import {
  OverviewCards,
  FredSection,
  CryptoTable,
  UsStocksTable,
  AsharesSection,
  WatchlistSection,
  useWatchlist,
} from "@/components/market-sections";
import { useLanguage, type DictKey } from "@/lib/i18n";

// 市场行情：与数据终端对齐的完整市场板块。
// BTC/ETH 逐秒实时行情由 MarketTicker（Binance WebSocket + 15 秒轮询后备 + 5 分钟快照对账）负责；
// 其余板块均为服务端快速轮询（15–30 秒），如实标注延迟。
const CATS: { id: string; key: DictKey }[] = [
  { id: "all", key: "markets.catAll" },
  { id: "overview", key: "markets.catOverview" },
  { id: "fred", key: "markets.catFred" },
  { id: "crypto", key: "markets.catCrypto" },
  { id: "ashares", key: "markets.catAshares" },
  { id: "usstocks", key: "markets.catUs" },
];

type Cat = (typeof CATS)[number]["id"];

export default function Markets() {
  const { t } = useLanguage();
  const [cat, setCat] = useState<Cat>("all");
  const watch = useWatchlist();
  const show = (id: Cat) => cat === "all" || cat === id;
  return (
    <div className="container">
      <div className="page-head">
        <div className="eyebrow">WHC MARKET INTELLIGENCE</div>
        <h1>{t("markets.title")}</h1>
        <p>{t("markets.intro")}</p>
      </div>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 24 }}>
        {CATS.map((c) => (
          <button
            key={c.id}
            type="button"
            className={`auth-tab${cat === c.id ? " active" : ""}`}
            onClick={() => setCat(c.id as Cat)}
          >
            {t(c.key)}
          </button>
        ))}
      </div>

      <div className="section" style={{ paddingTop: 0 }}>
        <div className="section-head">
          <div>
            <div className="eyebrow">MY WATCHLIST</div>
            <h2>{t("markets.watchlist")}</h2>
          </div>
        </div>
        <WatchlistSection watch={watch} />
      </div>

      {show("overview") ? (
        <div className="section" id="overview">
          <div className="section-head">
            <div>
              <div className="eyebrow">METALS & INDICES</div>
              <h2>{t("markets.metals")}</h2>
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
              <h2>{t("markets.treasuries")}</h2>
            </div>
            <span className="tag">{t("tag.fredDaily")}</span>
          </div>
          <FredSection seriesIds={["DGS2", "DGS10", "DGS30"]} />
        </div>
      ) : null}

      {show("crypto") ? (
        <div className="section" id="crypto">
          <div className="section-head">
            <div>
              <div className="eyebrow">CRYPTO SPOT</div>
              <h2>{t("markets.crypto")}</h2>
            </div>
            <span className="tag">BINANCE · WEBSOCKET 1S</span>
          </div>
          <MarketTicker />
          <div className="notice">{t("markets.cryptoNote")}</div>
          <h3 style={{ margin: "26px 0 12px", fontSize: 17 }}>{t("markets.klines")}</h3>
          <BtcChart />
          <h3 style={{ margin: "30px 0 12px", fontSize: 17 }}>{t("markets.cryptoAll")}</h3>
          <CryptoTable watch={watch} />
        </div>
      ) : null}

      {show("ashares") ? (
        <div className="section" id="ashares">
          <div className="section-head">
            <div>
              <div className="eyebrow">A SHARES</div>
              <h2>{t("markets.ashares")}</h2>
            </div>
            <span className="tag">{t("tag.ashares60s")}</span>
          </div>
          <AsharesSection watch={watch} />
        </div>
      ) : null}

      {show("usstocks") ? (
        <div className="section" id="usstocks">
          <div className="section-head">
            <div>
              <div className="eyebrow">US TECH STOCKS</div>
              <h2>{t("markets.usTech")}</h2>
            </div>
            <span className="tag">TRADINGVIEW · 20S</span>
          </div>
          <UsStocksTable watch={watch} />
        </div>
      ) : null}
    </div>
  );
}
