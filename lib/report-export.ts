// 报告导出 HTML（列表页与详情页共用）：含来源引用、适用资产、研究期限。
export type ExportableReport = {
  kind: string;
  title: string;
  body: string;
  event_date: string | null;
  created_at: string;
  sources?: { title: string; url: string }[];
  applicable_assets?: string[];
  research_period?: string | null;
};

export function escapeHtml(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function exportReportHtml(r: ExportableReport, kindLabel: string) {
  const sources = Array.isArray(r.sources) ? r.sources : [];
  const assets = Array.isArray(r.applicable_assets) ? r.applicable_assets : [];
  const sourcesHtml =
    sources.length > 0
      ? `<h2 style="font-size:15px;margin-top:28px">来源引用</h2><ol>${sources
          .map((s) => `<li><a href="${escapeHtml(s.url)}">${escapeHtml(s.title)}</a></li>`)
          .join("")}</ol>`
      : "";
  const metaExtra = [
    assets.length > 0 ? `适用资产：${assets.map(escapeHtml).join("、")}` : "",
    r.research_period ? `研究期限：${escapeHtml(r.research_period)}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  const html = `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><title>${escapeHtml(r.title)} - 猎鲸资本研究报告</title><style>body{font-family:"Noto Sans SC",sans-serif;max-width:760px;margin:40px auto;padding:0 20px;color:#111;line-height:1.9}h1{font-size:26px;border-bottom:2px solid #d6b46a;padding-bottom:12px}.meta{color:#666;font-size:13px;margin:12px 0 24px}pre{white-space:pre-wrap;font:inherit}.foot{margin-top:40px;border-top:1px solid #ddd;padding-top:12px;color:#888;font-size:12px}</style></head><body><h1>${escapeHtml(r.title)}</h1><div class="meta">猎鲸资本 WHALE HUNT CAPITAL · ${kindLabel} · ${r.event_date ?? r.created_at.slice(0, 10)}${metaExtra ? ` · ${metaExtra}` : ""} · 仅供信息与教育用途，不构成投资建议</div><pre>${escapeHtml(r.body)}</pre>${sourcesHtml}<div class="foot">猎鲸资本 · 捕捉概率，驾驭风险。</div></body></html>`;
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `WHC-${r.kind}-${r.event_date ?? r.created_at.slice(0, 10)}-${r.title}.html`;
  a.click();
  URL.revokeObjectURL(url);
}

// 分享链接：报告详情页（可直接打开）。
export function reportShareUrl(id: string): string {
  return `${window.location.origin}/reports/${id}`;
}

export function xShareUrl(title: string, url: string): string {
  return `https://twitter.com/intent/tweet?text=${encodeURIComponent(title)}&url=${encodeURIComponent(url)}`;
}

export function weiboShareUrl(title: string, url: string): string {
  return `https://service.weibo.com/share/share.php?url=${encodeURIComponent(url)}&title=${encodeURIComponent(title)}`;
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  }
}
