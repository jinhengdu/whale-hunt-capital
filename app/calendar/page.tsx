"use client";

import { useLanguage } from "@/lib/i18n";

// 经济日历：近期重要经济事件按日期排序。
// 只写已知的近期日期（FOMC 2026-12-09、非农 2026-12-04）；
// 其余按常规发布周期说明，不编造不确定的具体日期。
const EVENTS = [
  {
    date: "2026-12-04",
    time: "21:30 北京时间",
    title: "美国非农就业报告（11 月）",
    kind: "就业",
    desc: "新增非农就业人数、失业率、平均时薪。直接影响美联储加息预期与金价，是每月最重要的就业数据。",
  },
  {
    date: "2026-12-09",
    time: "次日凌晨 03:00 北京时间（决议）",
    title: "美联储 FOMC 利率决议",
    kind: "利率",
    desc: "12 月议息会议：公布利率决定、政策声明与点阵图，随后鲍威尔召开新闻发布会。市场关注点阵图对 2027 年利率路径的指引。",
  },
];

const CYCLES = [
  { name: "非农就业报告", cycle: "每月第一个周五（冬令时 21:30、夏令时 20:30）", note: "新增就业、失业率、时薪三项同看" },
  { name: "CPI（消费者物价指数）", cycle: "每月中旬（冬令时 21:30、夏令时 20:30）", note: "通胀最重要的月度读数，分项看核心 CPI" },
  { name: "PCE（个人消费支出物价指数）", cycle: "每月下旬（冬令时 21:30、夏令时 20:30）", note: "美联储最看重的通胀指标，核心 PCE 尤为关键" },
  { name: "FOMC 利率决议", cycle: "每年 8 次", note: "决议 + 声明 + 点阵图（季度会议）+ 新闻发布会" },
  { name: "GDP", cycle: "每季度公布初值、修正值、终值", note: "看增速与结构：消费、投资、净出口的贡献" },
  { name: "初请失业金人数", cycle: "每周四（冬令时 21:30、夏令时 20:30）", note: "高频就业先行指标" },
];

export default function CalendarPage() {
  const { t } = useLanguage();
  return (
    <div className="container">
      <div className="page-head">
        <div className="eyebrow">ECONOMIC CALENDAR</div>
        <h1>{t("calendar.title")}</h1>
        <p>{t("calendar.intro")}</p>
      </div>
      <div className="section" style={{ paddingTop: 0 }}>
        <div className="section-head">
          <div>
            <div className="eyebrow">UPCOMING</div>
            <h2>{t("calendar.upcoming")}</h2>
          </div>
        </div>
        {EVENTS.map((e) => (
          <div key={e.date} className="card" style={{ marginBottom: 14 }}>
            <div className="eyebrow">{e.date} · {e.time}</div>
            <h3>{e.title}</h3>
            <p>{e.desc}</p>
            <span className="tag">{e.kind}</span>
          </div>
        ))}
      </div>
      <div className="section">
        <div className="section-head">
          <div>
            <div className="eyebrow">RELEASE CYCLE</div>
            <h2>{t("calendar.cycles")}</h2>
          </div>
        </div>
        <div style={{ overflowX: "auto" }}>
          <table className="table">
            <thead>
              <tr>
                <th>{t("calendar.thData")}</th>
                <th>{t("calendar.thCycle")}</th>
                <th>{t("calendar.thWatch")}</th>
              </tr>
            </thead>
            <tbody>
              {CYCLES.map((c) => (
                <tr key={c.name}>
                  <td>{c.name}</td>
                  <td>{c.cycle}</td>
                  <td>{c.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="notice">{t("calendar.notice")}</div>
      </div>
    </div>
  );
}
