"use client";

import { FredSection } from "@/components/market-sections";

// 宏观研究：FRED 全部 10 个系列，每系列一张卡片（最新值、观测日期、历史折线图）。
// 数据源：FRED 官方 API（圣路易斯联储），日频；未配 FRED_API_KEY 时显示「待配置」。
export default function Macro() {
  return (
    <div className="container">
      <div className="page-head">
        <div className="eyebrow">MACRO RESEARCH</div>
        <h1>宏观研究</h1>
        <p>
          追踪货币政策、通胀、就业、经济增长与全球流动性。数据来自 FRED
          （圣路易斯联储）官方数据库，日频，按观测日期展示。
        </p>
      </div>
      <div className="section" style={{ paddingTop: 0 }}>
        <div className="section-head">
          <div>
            <div className="eyebrow">FRED · 10 SERIES</div>
            <h2>美债收益率与核心宏观数据</h2>
          </div>
          <span className="tag">FRED · 日频</span>
        </div>
        <FredSection />
      </div>
      <div className="section">
        <div className="section-head">
          <div>
            <div className="eyebrow">FRAMEWORK</div>
            <h2>宏观研究框架</h2>
          </div>
        </div>
        <div className="grid grid-2">
          <div className="card">
            <h3>美联储政策传导</h3>
            <p>
              美联储通过联邦基金利率与资产负债表调节流动性：加息提高全社会的融资成本，压低资产估值与通胀预期；
              降息则相反。利率变化首先传导到短端美债（DGS2），再沿收益率曲线传导到长端（DGS10、DGS30），
              进而影响美元汇率、信贷条件与风险资产定价。观察 2 年与 10 年收益率之差，可以判断市场对增长与衰退的预期。
            </p>
          </div>
          <div className="card">
            <h3>通胀与就业的关系</h3>
            <p>
              通胀（CPI、PCE）与就业（失业率 UNRATE、非农就业 PAYEMS）是美联储双重使命的两个锚。
              就业市场过热会推高工资，进而推高服务通胀；就业走弱则削弱消费与通胀动能。
              核心 PCE 是美联储最看重的通胀指标——剔除食品与能源后更能反映趋势性价格压力。
              判断政策方向时，要同时看通胀是否回落、就业是否恶化，以及两者变化的速度，而非只看单月数值。
            </p>
          </div>
          <div className="card">
            <h3>如何读这些数据</h3>
            <p>
              收益率看水平与曲线形态：短端反映当前政策，长端反映增长与通胀预期；通胀看同比与环比的组合，
              单月波动服从趋势判断；就业看新增人数、失业率与薪资增速三者的合力；
              GDP 看增速与结构（消费、投资、净出口各自的贡献）。所有数据均为日频或月频官方统计，
              按观测日期展示，不做盘中推断。
            </p>
          </div>
          <div className="card">
            <h3>数据说明</h3>
            <p>
              本页数据来自 FRED 官方 API，需要站长配置 FRED_API_KEY（免费注册）后自动显示。
              未配置时对应卡片显示「待配置」，不展示占位数字。历史折线为最近 120 个观测值。
              本站研究内容仅供信息与教育用途，不构成投资建议。
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
