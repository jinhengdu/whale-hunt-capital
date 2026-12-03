"use client";

import { useState } from "react";
import { copyText, reportShareUrl, weiboShareUrl, xShareUrl } from "@/lib/report-export";

// 报告分享按钮：复制链接（可粘贴到微信等）+ X + 微博。
export default function ReportShareButtons({
  id,
  title,
  copiedText,
  copyFailText,
  copyLabel,
  xLabel,
  weiboLabel,
}: {
  id: string;
  title: string;
  copiedText: string;
  copyFailText: string;
  copyLabel: string;
  xLabel: string;
  weiboLabel: string;
}) {
  const [msg, setMsg] = useState("");
  const url = reportShareUrl(id);
  const copy = async () => {
    const ok = await copyText(url);
    setMsg(ok ? copiedText : copyFailText);
  };
  return (
    <span style={{ display: "inline-flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
      <button type="button" className="auth-tab" onClick={copy}>
        {copyLabel}
      </button>
      <a className="auth-tab" href={xShareUrl(title, url)} target="_blank" rel="noopener noreferrer">
        {xLabel}
      </a>
      <a className="auth-tab" href={weiboShareUrl(title, url)} target="_blank" rel="noopener noreferrer">
        {weiboLabel}
      </a>
      {msg ? (
        <span className="muted" style={{ fontSize: 12 }}>
          {msg}
        </span>
      ) : null}
    </span>
  );
}
