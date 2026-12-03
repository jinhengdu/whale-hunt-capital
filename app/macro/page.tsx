"use client";

import { FredSection } from "@/components/market-sections";
import { useLanguage, type DictKey } from "@/lib/i18n";

// 宏观研究：FRED 全部 10 个系列，每系列一张卡片（最新值、观测日期、历史折线图）。
// 数据源：FRED 官方 API（圣路易斯联储），日频；未配 FRED_API_KEY 时显示「待配置」。
const CARDS: [DictKey, DictKey][] = [
  ["macro.card1.title", "macro.card1.body"],
  ["macro.card2.title", "macro.card2.body"],
  ["macro.card3.title", "macro.card3.body"],
  ["macro.card4.title", "macro.card4.body"],
];

export default function Macro() {
  const { t } = useLanguage();
  return (
    <div className="container">
      <div className="page-head">
        <div className="eyebrow">MACRO RESEARCH</div>
        <h1>{t("macro.title")}</h1>
        <p>{t("macro.intro")}</p>
      </div>
      <div className="section" style={{ paddingTop: 0 }}>
        <div className="section-head">
          <div>
            <div className="eyebrow">FRED · 10 SERIES</div>
            <h2>{t("macro.yields")}</h2>
          </div>
          <span className="tag">{t("tag.fredMixed")}</span>
        </div>
        <FredSection />
      </div>
      <div className="section">
        <div className="section-head">
          <div>
            <div className="eyebrow">FRAMEWORK</div>
            <h2>{t("macro.framework")}</h2>
          </div>
        </div>
        <div className="grid grid-2">
          {CARDS.map(([titleKey, bodyKey]) => (
            <div className="card" key={titleKey}>
              <h3>{t(titleKey)}</h3>
              <p>{t(bodyKey)}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
