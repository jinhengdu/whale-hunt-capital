"use client";
// 剩余骨架页：关于我们、联系我们。
// 宏观研究、交易策略、风险管理、研究报告、经济日历、观点验证
// 已做成独立页面（app/macro、app/strategies、app/risk、
// app/reports、app/calendar、app/track-record），静态路由优先于本动态路由。
// 不在表里的栏目返回 404，不再显示「内容正在建设中」的占位，
// 避免让人以为已删的栏目还在。
import { notFound, useParams } from "next/navigation";
import { useLanguage, type DictKey } from "@/lib/i18n";

const content: Record<string, { en: string; titleKey: DictKey; descKey: DictKey; items: DictKey[] }> = {
  about: {
    en: "ABOUT WHC",
    titleKey: "section.aboutTitle",
    descKey: "section.aboutDesc",
    items: ["section.about1", "section.about2", "section.about3"],
  },
  contact: {
    en: "CONTACT",
    titleKey: "section.contactTitle",
    descKey: "section.contactDesc",
    items: ["section.contact1", "section.contact2", "section.contact3"],
  },
};

export default function SectionPage() {
  const { t } = useLanguage();
  const params = useParams();
  const section = params.section as string;
  const c = content[section];
  if (!c) notFound();
  return (
    <div className="container">
      <div className="page-head">
        <div className="eyebrow">{c.en}</div>
        <h1>{t(c.titleKey)}</h1>
        <p>{t(c.descKey)}</p>
      </div>
      <div className="grid grid-2">
        {c.items.map((key, i) => (
          <div className="card" key={key}>
            <span className="tag">0{i + 1}</span>
            <h3>{t(key)}</h3>
            <p>{t("section.coming")}</p>
          </div>
        ))}
      </div>
      <div className="notice">{t("section.framework")}</div>
    </div>
  );
}
