// 剩余骨架页：关于我们、联系我们。
// 宏观研究、交易策略、风险管理、研究报告、经济日历、观点验证
// 已做成独立页面（app/macro、app/strategies、app/risk、
// app/reports、app/calendar、app/track-record），静态路由优先于本动态路由。
// 不在表里的栏目返回 404，不再显示「内容正在建设中」的占位，
// 避免让人以为已删的栏目还在。
import { notFound } from "next/navigation";

const content: Record<string, { en: string; title: string; desc: string; items: string[] }> = {
  about: {
    en: "ABOUT WHC",
    title: "关于猎鲸资本",
    desc: "以概率理解市场，以风险管理保护资本。",
    items: ["独立金融研究", "概率与统计方法", "纪律化风险管理"],
  },
  contact: {
    en: "CONTACT",
    title: "联系我们",
    desc: "商务合作、数据合作与研究交流。",
    items: ["数据供应商合作", "研究内容交流", "平台技术合作"],
  },
};

export function generateStaticParams() {
  return Object.keys(content).map((section) => ({ section }));
}

export default async function SectionPage({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  const c = content[section];
  if (!c) notFound();
  return (
    <div className="container">
      <div className="page-head">
        <div className="eyebrow">{c.en}</div>
        <h1>{c.title}</h1>
        <p>{c.desc}</p>
      </div>
      <div className="grid grid-2">
        {c.items.map((x, i) => (
          <div className="card" key={x}>
            <span className="tag">0{i + 1}</span>
            <h3>{x}</h3>
            <p>该模块将在后续版本逐步接入数据、研究内容和交互功能。</p>
          </div>
        ))}
      </div>
      <div className="notice">本页面为第一阶段功能框架，尚未接入对应的实时数据或完整研究内容。</div>
    </div>
  );
}
