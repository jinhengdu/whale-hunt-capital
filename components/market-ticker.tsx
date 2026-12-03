"use client";
import { useEffect, useRef, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { StatusTag } from "@/components/market-status";
import type { MarketStatus } from "@/lib/market/normalize";
// /api/market 返回数值（P0-3，不再是字符串）；WebSocket 推送仍是字符串，两者都兼容。
type Item = {
  symbol: string;
  price: number | string;
  change: number | string;
  volume: number | string;
  marketTime?: string | null;
  fetchedAt?: string;
  status?: MarketStatus;
};

const SYMBOLS = ["BTCUSDT", "ETHUSDT"];
// Binance 组合行情流: /ws 端点用 / 分隔多个 stream, 推送为 tick 级 24hrTicker 事件
const WS_URL =
  "wss://stream.binance.vision/ws/" +
  SYMBOLS.map((s) => s.toLowerCase() + "@ticker").join("/");

// 24hrTicker 事件字段: s 交易对, c 最新价, P 24h 涨跌幅 %, v 24h 成交量
function fromTicker(d: { s: string; c: string; P: string; v: string }): Item {
  return { symbol: d.s, price: d.c, change: d.P, volume: d.v };
}

export function MarketTicker() {
  const { t, locale } = useLanguage();
  const tRef = useRef(t);
  tRef.current = t;
  const [items, setItems] = useState<Item[]>([]);
  const [error, setError] = useState("");
  const [live, setLive] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  // 轮询快照的数据状态（/api/market 返回）：WS 直连时为实时，轮询后备时按快照状态显示。
  const [snapshotStatus, setSnapshotStatus] = useState<MarketStatus | undefined>(undefined);
  const wsRef = useRef<WebSocket | null>(null);
  const retryRef = useRef(0);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const refreshRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;

    // 先用服务端路由拉一次快照, 不让卡片空等
    const loadSnapshot = async () => {
      try {
        const r = await fetch("/api/market", { cache: "no-store" });
        if (!r.ok) throw new Error("Market data unavailable");
        const d = await r.json();
        if (aliveRef.current) setItems(Array.isArray(d) ? d : []);
        if (aliveRef.current && Array.isArray(d) && d.length > 0) {
          // 快照整体状态取最差一项（BTC/ETH 任一过期即标出）
          const worst: MarketStatus | undefined = d.some((x: Item) => x.status === "ERROR")
            ? "ERROR"
            : d.some((x: Item) => x.status === "STALE")
              ? "STALE"
              : d.some((x: Item) => x.status === "DELAYED")
                ? "DELAYED"
                : d.some((x: Item) => x.status === "LIVE")
                  ? "LIVE"
                  : undefined;
          setSnapshotStatus(worst);
        }
        if (aliveRef.current) setUpdatedAt(new Date());
      } catch {
        if (aliveRef.current) setError(tRef.current("ticker.error"));
      }
    };
    loadSnapshot();

    const stopPolling = () => {
      if (pollRef.current) {
        clearInterval(pollRef.current);
        pollRef.current = null;
      }
    };
    // WebSocket 不可用时的后备: 每 15 秒轮询服务端路由。
    // 原来是 2 秒——在中国连不上币安 WS 时，等于手机每分钟发 30 个请求，
    // 每个都是一次“中国 → Vercel → 美国函数 → Binance”的完整往返；15 秒够用。
    const startPolling = () => {
      if (pollRef.current) return;
      pollRef.current = setInterval(loadSnapshot, 15000);
    };
    const stopRefresh = () => {
      if (refreshRef.current) {
        clearInterval(refreshRef.current);
        refreshRef.current = null;
      }
    };

    const connect = () => {
      let ws: WebSocket;
      try {
        ws = new WebSocket(WS_URL);
      } catch {
        startPolling();
        return;
      }
      wsRef.current = ws;
      ws.onopen = () => {
        retryRef.current = 0;
        if (!aliveRef.current) return;
        setLive(true);
        setError("");
        stopPolling();
      };
      ws.onmessage = (e) => {
        try {
          const d = JSON.parse(e.data);
          if (!aliveRef.current || !d.s) return;
          const item = fromTicker(d);
          setItems((prev) => {
            const i = prev.findIndex((x) => x.symbol === item.symbol);
            if (i < 0) return [...prev, item];
            const next = [...prev];
            next[i] = item;
            return next;
          });
        } catch {
          // 忽略单条坏消息
        }
      };
      const reconnect = () => {
        if (!aliveRef.current) return;
        setLive(false);
        startPolling();
        retryRef.current += 1;
        const delay = Math.min(1000 * 2 ** retryRef.current, 15000);
        setTimeout(() => {
          if (aliveRef.current) connect();
        }, delay);
      };
      ws.onerror = () => {
        try {
          ws.close();
        } catch {
          // 已关闭
        }
      };
      ws.onclose = reconnect;
    };
    connect();

    // 每 5 分钟拉一次快照对账: WebSocket 万一静默断流, 数据也不会陈旧
    refreshRef.current = setInterval(loadSnapshot, 5 * 60 * 1000);

    return () => {
      aliveRef.current = false;
      stopPolling();
      stopRefresh();
      try {
        wsRef.current?.close();
      } catch {
        // 已关闭
      }
    };
  }, []);

  return (
    <div>
      <div style={{ marginBottom: 12 }}>
        <span className="tag">{live ? t("ticker.live") : t("ticker.polling")}</span>
        {!live && snapshotStatus ? (
          <span style={{ marginLeft: 8 }}>
            <StatusTag status={snapshotStatus} />
          </span>
        ) : null}
        {updatedAt ? (
          <span style={{ marginLeft: 8, opacity: 0.75 }}>
            {t("ticker.updated", { time: updatedAt.toLocaleTimeString(locale === "zh" ? "zh-CN" : "en-US", { hour12: false }) })}
          </span>
        ) : null}
      </div>
      <div className="grid grid-2">
        {SYMBOLS.map((s) => {
          const x = items.find((i) => i.symbol === s);
          return (
            <div className="card" key={s}>
              <div className="market-row">
                <span className="market-symbol">{s.replace("USDT", "/USDT")}</span>
                <span className="tag">BINANCE SPOT</span>
              </div>
              {x ? (
                <>
                  <div className="market-price">
                    ${Number(x.price).toLocaleString("en-US", { maximumFractionDigits: 2 })}
                  </div>
                  <div className={"market-change " + (Number(x.change) >= 0 ? "positive" : "negative")}>
                    {Number(x.change) >= 0 ? "+" : ""}
                    {Number(x.change).toFixed(2)}% · 24H
                  </div>
                  <p style={{ marginTop: 12 }}>
                    {t("ticker.volume24h")}{Number(x.volume).toLocaleString("en-US", { maximumFractionDigits: 2 })}
                  </p>
                </>
              ) : (
                <div className="loading">{error || t("ticker.loading")}</div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
