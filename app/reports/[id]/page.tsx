"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { useLanguage, type DictKey } from "@/lib/i18n";
import { exportReportHtml } from "@/lib/report-export";
import ReportShareButtons from "@/components/report-share";

const KINDS: { id: string; key: DictKey }[] = [
  { id: "daily", key: "reports.kindDaily" },
  { id: "weekly", key: "reports.kindWeekly" },
  { id: "monthly", key: "reports.kindMonthly" },
  { id: "fomc", key: "reports.kindFomc" },
  { id: "nfp", key: "reports.kindNfp" },
  { id: "metals", key: "reports.kindMetals" },
  { id: "case", key: "reports.kindCase" },
  { id: "macro", key: "reports.kindMacro" },
];

type Report = {
  id: string;
  kind: string;
  title: string;
  body: string;
  visibility: string;
  event_date: string | null;
  created_at: string;
  sources: { title: string; url: string }[];
  applicable_assets: string[];
  research_period: string | null;
};

// 报告详情页：分享链接的落点（/reports/<id>），可直接打开阅读。
export default function ReportDetailPage() {
  const { t, locale } = useLanguage();
  const timeLocale = locale === "zh" ? "zh-CN" : "en-US";
  const params = useParams();
  const id = String(params?.id ?? "");
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!id) return;
    fetch(`/api/reports?id=${encodeURIComponent(id)}`)
      .then((r) => r.json())
      .then((d) => {
        const items = Array.isArray(d?.items) ? d.items : [];
        setReport(items.length > 0 ? items[0] : null);
      })
      .catch(() => setReport(null))
      .finally(() => setLoading(false));
  }, [id]);

  const kindLabel = (kind: string) => {
    const k = KINDS.find((x) => x.id === kind);
    return k ? t(k.key) : kind;
  };

  return (
    <div className="container">
      {loading ? (
        <p className="loading">{t("reports.loading")}</p>
      ) : !report ? (
        <div className="notice">{t("reports.notFound")}</div>
      ) : (
        <div className="card">
          <span className="tag">{kindLabel(report.kind)}</span>
          {report.visibility === "internal" ? (
            <span className="tag" style={{ marginLeft: 6 }}>
              {t("reports.internalOnly")}
            </span>
          ) : null}
          <h1 style={{ fontSize: 22, marginTop: 10 }}>{report.title}</h1>
          <div className="muted" style={{ fontSize: 12, marginBottom: 8 }}>
            {report.event_date ? `${t("reports.eventDateLabel")} ${report.event_date} · ` : ""}
            {t("reports.publishedAt")} {new Date(report.created_at).toLocaleString(timeLocale, { hour12: false })}
          </div>
          {Array.isArray(report.applicable_assets) && report.applicable_assets.length > 0 ? (
            <div style={{ fontSize: 13, marginBottom: 6 }}>
              <strong>{t("reports.assets")}：</strong>
              {report.applicable_assets.map((a) => (
                <span key={a} className="tag" style={{ marginRight: 6 }}>
                  {a}
                </span>
              ))}
            </div>
          ) : null}
          {report.research_period ? (
            <div style={{ fontSize: 13, marginBottom: 6 }}>
              <strong>{t("reports.period")}：</strong>
              {report.research_period}
            </div>
          ) : null}
          <div style={{ whiteSpace: "pre-wrap", lineHeight: 1.9, fontSize: 14, marginTop: 14 }}>{report.body}</div>
          <div style={{ marginTop: 20 }}>
            <h3 style={{ fontSize: 15 }}>{t("reports.sources")}</h3>
            {Array.isArray(report.sources) && report.sources.length > 0 ? (
              <ol style={{ fontSize: 14, lineHeight: 2 }}>
                {report.sources.map((s) => (
                  <li key={s.url}>
                    <a href={s.url} target="_blank" rel="noopener noreferrer">
                      {s.title}
                    </a>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="muted" style={{ fontSize: 13 }}>
                {t("reports.noSources")}
              </p>
            )}
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginTop: 20 }}>
            <ReportShareButtons
              id={report.id}
              title={report.title}
              copiedText={t("reports.copied")}
              copyFailText={t("reports.copyFail")}
              copyLabel={t("reports.copyLink")}
              xLabel={t("reports.shareX")}
              weiboLabel={t("reports.shareWeibo")}
            />
            <button type="button" className="auth-tab" onClick={() => exportReportHtml(report, kindLabel(report.kind))}>
              {t("reports.export")}
            </button>
            <a className="auth-tab" href="/reports">
              {t("reports.backToList")}
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
