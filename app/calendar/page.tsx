"use client";

import { useEffect, useState } from "react";
import { useLanguage, type Locale } from "@/lib/i18n";

// 经济日历：近期重要经济事件。
// 事件只存 UTC 瞬间 + 持续时长；北京时间、美东时间、本地时间全部由代码换算，
// 不手写任何一个时区的时间，避免夏令时切换写错。
// 只写已确认的日期（ADP 2026-12-02、非农 2026-12-04、FOMC 2026-12-09）；
// 其余按常规发布周期说明，不编造不确定的具体日期。
type LText = { zh: string; en: string };

type CalEvent = {
  id: string;
  utc: string; // ISO 瞬间
  durationMin: number; // 发布后多久算"进行中"（覆盖新闻发布会等）
  title: LText;
  kind: LText;
  desc: LText;
  actual: LText | null; // null = 待公布
  expected: LText;
  previous: LText;
  revision: LText;
  source: LText;
};

const EVENTS: CalEvent[] = [
  {
    id: "adp-2026-12-02",
    utc: "2026-12-02T13:15:00Z", // 美东 08:15 EST（冬令时）发布 = 北京时间 21:15
    durationMin: 60,
    title: { zh: "ADP 全国就业报告（11 月）", en: "ADP National Employment Report (November)" },
    kind: { zh: "就业", en: "Jobs" },
    desc: {
      zh: "私营部门新增就业人数。非农公布前两天发布，是就业市场的高频先行信号。",
      en: "Private-sector job gains. Released two days before payrolls, a high-frequency leading signal for the labour market.",
    },
    actual: { zh: "+7.6 万", en: "+76k" },
    expected: { zh: "+8 万", en: "+80k" },
    previous: { zh: "+6.7 万（10 月，修正后）", en: "+67k (October, revised)" },
    revision: { zh: "10 月由初值下修至 +6.7 万", en: "October revised down to +67k" },
    source: { zh: "来源：ADP 全国就业报告；预期为市场共识。", en: "Source: ADP National Employment Report; consensus for expectations." },
  },
  {
    id: "nfp-2026-12-04",
    utc: "2026-12-04T13:30:00Z", // 美东 08:30 EST（冬令时）= 北京时间 21:30
    durationMin: 60,
    title: { zh: "美国非农就业报告（11 月）", en: "US Nonfarm Payrolls (November)" },
    kind: { zh: "就业", en: "Jobs" },
    desc: {
      zh: "新增非农就业人数、失业率、平均时薪。直接影响美联储加息预期与金价，是每月最重要的就业数据。",
      en: "Payroll gains, unemployment rate and average hourly earnings. Moves Fed hike expectations and gold directly — the month's most important jobs data.",
    },
    actual: { zh: "-0.6 万；失业率 4.0%；时薪环比 +0.2%", en: "-6k; unemployment 4.0%; hourly earnings +0.2% m/m" },
    expected: { zh: "+9 万；失业率 4.1%；时薪环比 +0.3%", en: "+90k; unemployment 4.1%; hourly earnings +0.3% m/m" },
    previous: { zh: "+14.4 万（10 月，修正后）", en: "+144k (October, revised)" },
    revision: { zh: "9–10 月合计下修 7.8 万", en: "Sep–Oct revised down by 78k combined" },
    source: { zh: "来源：美国劳工部；预期为市场共识（见本站 FOMC 研究报告）。", en: "Source: US Department of Labor; consensus expectations (see our FOMC research report)." },
  },
  {
    id: "fomc-2026-12-09",
    utc: "2026-12-09T19:00:00Z", // 美东 14:00 EST（冬令时）= 北京时间次日 03:00
    durationMin: 180, // 决议 + 声明 + 新闻发布会
    title: { zh: "美联储 FOMC 利率决议", en: "Fed FOMC Rate Decision" },
    kind: { zh: "利率", en: "Rates" },
    desc: {
      zh: "12 月议息会议：公布利率决定、政策声明与点阵图，随后主席沃什召开新闻发布会。市场关注点阵图对 2027 年利率路径的指引。",
      en: "December meeting: rate decision, policy statement and dot plot, followed by Chair Warsh's press conference. Markets watch the dot plot for the 2027 rate path.",
    },
    actual: { zh: "加息 25bp 至 4.00–4.25%", en: "25bp hike to 4.00–4.25%" },
    expected: { zh: "加息 25bp 至 4.00–4.25%", en: "25bp hike to 4.00–4.25%" },
    previous: { zh: "3.75–4.00%", en: "3.75–4.00%" },
    revision: { zh: "—", en: "—" },
    source: { zh: "来源：美联储；预期为 CME FedWatch 隐含概率（加息约 99–100%）。", en: "Source: Federal Reserve; expectations from CME FedWatch (hike priced ~99–100%)." },
  },
  {
    id: "pce-2026-12-23",
    utc: "2026-12-23T13:30:00Z",
    durationMin: 60,
    title: { zh: "美国 PCE 物价指数（11 月）+ 三季度 GDP 终值", en: "US PCE Price Index (November) + Q3 GDP Third Estimate" },
    kind: { zh: "通胀", en: "Inflation" },
    desc: {
      zh: "核心 PCE 是美联储最看重的通胀指标，直接影响 2027 年加息路径定价；同日公布三季度 GDP 终值。",
      en: "Core PCE is the Fed's preferred inflation gauge and drives pricing of the 2027 hike path; Q3 GDP third estimate lands the same morning.",
    },
    actual: null,
    expected: { zh: "—", en: "—" },
    previous: { zh: "—", en: "—" },
    revision: { zh: "—", en: "—" },
    source: { zh: "来源：美国经济分析局（BEA）发布日程。", en: "Source: BEA release schedule." },
  },
  {
    id: "nfp-2027-01-08",
    utc: "2027-01-08T13:30:00Z",
    durationMin: 60,
    title: { zh: "美国非农就业报告（12 月）", en: "US Nonfarm Payrolls (December)" },
    kind: { zh: "就业", en: "Jobs" },
    desc: {
      zh: "11 月非农意外转负后，12 月数据验证就业是噪音还是趋势；同日一并修订近五年季节调整数据。",
      en: "After November payrolls unexpectedly turned negative, December data show whether it was noise or trend; five years of seasonal revisions land the same day.",
    },
    actual: null,
    expected: { zh: "—", en: "—" },
    previous: { zh: "-0.6 万；失业率 4.0%（11 月）", en: "-6k; unemployment 4.0% (November)" },
    revision: { zh: "—", en: "—" },
    source: { zh: "来源：美国劳工统计局（BLS）发布日程。", en: "Source: BLS release schedule." },
  },
  {
    id: "cpi-2027-01-13",
    utc: "2027-01-13T13:30:00Z",
    durationMin: 60,
    title: { zh: "美国 CPI（12 月）", en: "US CPI (December)" },
    kind: { zh: "通胀", en: "Inflation" },
    desc: {
      zh: "1 月 FOMC 前最后一份重要通胀读数，核心 CPI 环比是观察通胀黏性的关键。",
      en: "The last major inflation read before the January FOMC; core CPI m/m is key for inflation stickiness.",
    },
    actual: null,
    expected: { zh: "—", en: "—" },
    previous: { zh: "同比 +3.7%（11 月）", en: "+3.7% y/y (November)" },
    revision: { zh: "—", en: "—" },
    source: { zh: "来源：美国劳工统计局（BLS）发布日程。", en: "Source: BLS release schedule." },
  },
  {
    id: "fomc-2027-01-27",
    utc: "2027-01-27T19:00:00Z",
    durationMin: 180,
    title: { zh: "美联储 FOMC 利率决议（2027 年首次）", en: "Fed FOMC Rate Decision (first of 2027)" },
    kind: { zh: "利率", en: "Rates" },
    desc: {
      zh: "2027 年首次议息会议（1 月 26–27 日），无点阵图。市场关注声明措辞对后续加息节奏的指引。",
      en: "First meeting of 2027 (Jan 26–27), no dot plot. Markets watch statement language for guidance on the pace of further hikes.",
    },
    actual: null,
    expected: { zh: "—", en: "—" },
    previous: { zh: "4.00–4.25%（2026 年 12 月加息后）", en: "4.00–4.25% (after December 2026 hike)" },
    revision: { zh: "—", en: "—" },
    source: { zh: "来源：美联储 FOMC 会议日历。", en: "Source: Federal Reserve FOMC meeting calendar." },
  },
  {
    id: "pce-2027-01-28",
    utc: "2027-01-28T13:30:00Z",
    durationMin: 60,
    title: { zh: "美国 PCE 物价指数（12 月）+ 四季度 GDP 初值", en: "US PCE Price Index (December) + Q4 GDP Advance Estimate" },
    kind: { zh: "通胀", en: "Inflation" },
    desc: {
      zh: "FOMC 次日公布：核心 PCE 与四季度 GDP 初值同日落地，验证增长与通胀组合。",
      en: "The day after the FOMC: core PCE and Q4 GDP advance estimate together test the growth-inflation mix.",
    },
    actual: null,
    expected: { zh: "—", en: "—" },
    previous: { zh: "—", en: "—" },
    revision: { zh: "—", en: "—" },
    source: { zh: "来源：美国经济分析局（BEA）发布日程。", en: "Source: BEA release schedule." },
  }
];

const CYCLES = [
  { name: "非农就业报告", cycle: "每月第一个周五（冬令时 21:30、夏令时 20:30）", note: "新增就业、失业率、时薪三项同看" },
  { name: "CPI（消费者物价指数）", cycle: "每月中旬（冬令时 21:30、夏令时 20:30）", note: "通胀最重要的月度读数，分项看核心 CPI" },
  { name: "PCE（个人消费支出物价指数）", cycle: "每月下旬（冬令时 21:30、夏令时 20:30）", note: "美联储最看重的通胀指标，核心 PCE 尤为关键" },
  { name: "FOMC 利率决议", cycle: "每年 8 次", note: "决议 + 声明 + 点阵图（季度会议）+ 新闻发布会" },
  { name: "GDP", cycle: "每季度公布初值、修正值、终值", note: "看增速与结构：消费、投资、净出口的贡献" },
  { name: "初请失业金人数", cycle: "每周四（冬令时 21:30、夏令时 20:30）", note: "高频就业先行指标" }
];

// 在指定时区格式化事件瞬间（带星期）。Intl 按时区自动处理夏令时。
function fmtInZone(iso: string, timeZone: string, locale: Locale): string {
  return new Intl.DateTimeFormat(locale === "zh" ? "zh-CN" : "en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(iso));
}

// 美东当时是 EST（冬令时）还是 EDT（夏令时），由 Intl 直接读出。
function etAbbr(iso: string): "EST" | "EDT" {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    timeZoneName: "short",
  }).formatToParts(new Date(iso));
  return parts.find((p) => p.type === "timeZoneName")?.value === "EDT" ? "EDT" : "EST";
}

type EventStatus = "upcoming" | "live" | "ended";

function statusOf(e: CalEvent, now: number): EventStatus {
  const start = new Date(e.utc).getTime();
  if (now < start) return "upcoming";
  if (now < start + e.durationMin * 60000) return "live";
  return "ended";
}

export default function CalendarPage() {
  const { t, locale } = useLanguage();
  // now 只在客户端挂载后设置，避免服务端与客户端渲染不一致；
  // 每 60 秒刷新一次，事件状态到点自动翻转。
  const [now, setNow] = useState<number | null>(null);
  const [localZone, setLocalZone] = useState<string | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    setLocalZone(Intl.DateTimeFormat().resolvedOptions().timeZone || null);
    const id = setInterval(tick, 60000);
    return () => clearInterval(id);
  }, []);

  const upcoming = now === null ? [] : EVENTS.filter((e) => statusOf(e, now) !== "ended");
  const ended = now === null ? [] : EVENTS.filter((e) => statusOf(e, now) === "ended");

  const renderEvent = (e: CalEvent) => {
    const status: EventStatus = now === null ? "upcoming" : statusOf(e, now);
    const abbr = etAbbr(e.utc);
    const dstLabel = abbr === "EST" ? t("calendar.dstStandard") : t("calendar.dstDaylight");
    const statusStyle =
      status === "live"
        ? { color: "var(--green)", borderColor: "var(--green)" }
        : status === "ended"
          ? { color: "var(--muted)", borderColor: "var(--line)" }
          : { color: "var(--gold)", borderColor: "#8b7447" };
    return (
      <div key={e.id} className="card" style={{ marginBottom: 14 }}>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <span className="tag">{e.kind[locale]}</span>
          <span className="tag" style={statusStyle}>
            {status === "live" ? t("calendar.statusLive") : status === "ended" ? t("calendar.statusEnded") : t("calendar.statusUpcoming")}
          </span>
        </div>
        <h3>{e.title[locale]}</h3>
        <div style={{ fontSize: 13, lineHeight: 2, color: "var(--muted)" }}>
          <div>
            {t("calendar.beijing")}：{fmtInZone(e.utc, "Asia/Shanghai", locale)}
          </div>
          <div>
            {t("calendar.eastern")}：{fmtInZone(e.utc, "America/New_York", locale)} {abbr}（{dstLabel}）
          </div>
          {localZone && localZone !== "Asia/Shanghai" && (
            <div>
              {t("calendar.local")}：{fmtInZone(e.utc, localZone, locale)}（{localZone}）
            </div>
          )}
        </div>
        <p style={{ marginTop: 10 }}>{e.desc[locale]}</p>
        <div style={{ overflowX: "auto", marginTop: 12 }}>
          <table className="table">
            <thead>
              <tr>
                <th>{t("calendar.thActual")}</th>
                <th>{t("calendar.thExpected")}</th>
                <th>{t("calendar.thPrevious")}</th>
                <th>{t("calendar.thRevision")}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>{e.actual ? e.actual[locale] : t("calendar.pending")}</td>
                <td>{e.expected[locale]}</td>
                <td>{e.previous[locale]}</td>
                <td>{e.revision[locale]}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 8 }}>{e.source[locale]}</div>
      </div>
    );
  };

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
        {now === null ? (
          <div className="loading">Loading…</div>
        ) : upcoming.length === 0 ? (
          <p className="muted">{t("calendar.noUpcoming")}</p>
        ) : (
          upcoming.map(renderEvent)
        )}
      </div>
      {ended.length > 0 && (
        <div className="section" style={{ paddingTop: 0 }}>
          <div className="section-head">
            <div>
              <div className="eyebrow">PAST</div>
              <h2>{t("calendar.ended")}</h2>
            </div>
          </div>
          {ended.map(renderEvent)}
        </div>
      )}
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
