// 行情数据状态标签（P0-2）：按 status 显示，过期数据醒目标记，不冒充实时。
// LIVE 绿、DELAYED 琥珀、STALE 红、ERROR 灰；STALE 时附一行过期提示。
"use client";

import { useLanguage, type DictKey } from "@/lib/i18n";
import type { MarketStatus } from "@/lib/market/normalize";

const STATUS_KEY: Record<MarketStatus, DictKey> = {
  LIVE: "market.status.live",
  DELAYED: "market.status.delayed",
  STALE: "market.status.stale",
  ERROR: "market.status.error",
};

const STATUS_STYLE: Record<MarketStatus, { color: string; bg: string; border: string }> = {
  LIVE: { color: "#2fbf71", bg: "rgba(47,191,113,0.12)", border: "rgba(47,191,113,0.4)" },
  DELAYED: { color: "#e0a63c", bg: "rgba(224,166,60,0.12)", border: "rgba(224,166,60,0.4)" },
  STALE: { color: "#e5484d", bg: "rgba(229,72,77,0.14)", border: "rgba(229,72,77,0.5)" },
  ERROR: { color: "#8a97a3", bg: "rgba(138,151,163,0.12)", border: "rgba(138,151,163,0.4)" },
};

export function StatusTag({ status }: { status: MarketStatus | null | undefined }) {
  const { t } = useLanguage();
  const s: MarketStatus = status ?? "ERROR";
  const style = STATUS_STYLE[s];
  return (
    <span
      className="tag"
      style={{
        color: style.color,
        background: style.bg,
        border: `1px solid ${style.border}`,
        fontSize: 11,
        padding: "1px 6px",
      }}
    >
      {t(STATUS_KEY[s])}
    </span>
  );
}

// 把 ISO 行情时间格式化为本地短时间（HH:MM），无时间时返回 —。
export function fmtMarketTime(marketTime: string | null | undefined, locale: string): string {
  if (!marketTime) return "—";
  const d = new Date(marketTime);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString(locale === "zh" ? "zh-CN" : "en-US", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}
