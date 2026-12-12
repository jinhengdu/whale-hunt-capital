"use client";

import { useState } from "react";
import QRCode from "qrcode";
import { useLanguage } from "@/lib/i18n";

// 一键分享卡片：把当前行情快照 + 二维码画成一张深海黑金图片，
// 可下载或调起系统分享（微信/朋友圈拉票用）。数据全部来自站内接口，
// 标注生成时间与来源，不编造。
type Row = { label: string; price: string; change: number | null };

function fmtPrice(n: number): string {
  if (!Number.isFinite(n)) return "—";
  if (Math.abs(n) >= 1000) return n.toLocaleString("en-US", { maximumFractionDigits: 0 });
  if (Math.abs(n) >= 10) return n.toFixed(2);
  return n.toFixed(4);
}

export function ShareCard() {
  const { t, locale } = useLanguage();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  const generate = async (): Promise<Blob | null> => {
    const [ov, cr] = await Promise.all([
      fetch("/api/overview").then((r) => r.json()).catch(() => null),
      fetch("/api/crypto").then((r) => r.json()).catch(() => null),
    ]);
    const rows: Row[] = [];
    const pick = (arr: any[], id: string, label: string) => {
      const it = arr?.find((x) => x.id === id || x.base === id);
      if (it) rows.push({ label, price: fmtPrice(Number(it.price)), change: Number(it.changePercent) });
    };
    pick(cr?.items ?? [], "BTC", "BTC 比特币");
    pick(cr?.items ?? [], "ETH", "ETH 以太坊");
    pick(ov?.items ?? [], "gold", "黄金 XAU/USD");
    pick(ov?.items ?? [], "sp500", "标普 500");
    pick(ov?.items ?? [], "nasdaq", "纳斯达克");
    pick(ov?.items ?? [], "dxy", "美元指数");
    if (rows.length === 0) return null;

    const W = 1080;
    const H = 1350;
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    // 深海黑底 + 金色边框
    ctx.fillStyle = "#07090d";
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = "#d6b46a";
    ctx.lineWidth = 3;
    ctx.strokeRect(36, 36, W - 72, H - 72);
    ctx.strokeStyle = "rgba(214,180,106,0.35)";
    ctx.lineWidth = 1;
    ctx.strokeRect(52, 52, W - 104, H - 104);

    const gold = "#d6b46a";
    const text = "#f2ead8";
    const muted = "#9a958a";
    ctx.textAlign = "center";
    ctx.fillStyle = gold;
    ctx.font = "600 34px Georgia, serif";
    ctx.fillText("W H A L E   H U N T   C A P I T A L", W / 2, 150);
    ctx.fillStyle = text;
    ctx.font = "700 92px 'PingFang SC', 'Microsoft YaHei', sans-serif";
    ctx.fillText("猎 鲸 资 本", W / 2, 270);
    ctx.fillStyle = muted;
    ctx.font = "32px 'PingFang SC', 'Microsoft YaHei', sans-serif";
    ctx.fillText("猎鲸于深海 · 制胜于无形", W / 2, 335);

    const now = new Date();
    ctx.font = "28px sans-serif";
    ctx.fillText(
      `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")} 行情快照`,
      W / 2,
      410,
    );

    // 行情行
    let y = 500;
    for (const r of rows) {
      ctx.textAlign = "left";
      ctx.fillStyle = text;
      ctx.font = "40px 'PingFang SC', 'Microsoft YaHei', sans-serif";
      ctx.fillText(r.label, 130, y);
      ctx.textAlign = "right";
      ctx.font = "600 44px Georgia, serif";
      ctx.fillText(r.price, 740, y);
      const up = (r.change ?? 0) >= 0;
      ctx.fillStyle = up ? "#2fbf71" : "#e5484d";
      ctx.font = "600 38px Georgia, serif";
      ctx.fillText(
        r.change === null || !Number.isFinite(r.change) ? "—" : `${up ? "+" : ""}${r.change.toFixed(2)}%`,
        950,
        y,
      );
      ctx.strokeStyle = "rgba(214,180,106,0.18)";
      ctx.beginPath();
      ctx.moveTo(130, y + 28);
      ctx.lineTo(950, y + 28);
      ctx.stroke();
      y += 92;
    }

    // 二维码 + 文案
    const url = "https://whale-hunt-capital.netlify.app";
    const qrData = await QRCode.toDataURL(url, { width: 280, margin: 1, color: { dark: "#07090d", light: "#f2ead8" } });
    const img = new Image();
    await new Promise<void>((resolve) => {
      img.onload = () => resolve();
      img.src = qrData;
    });
    ctx.drawImage(img, W / 2 - 140, y + 30, 280, 280);
    ctx.textAlign = "center";
    ctx.fillStyle = text;
    ctx.font = "34px 'PingFang SC', 'Microsoft YaHei', sans-serif";
    ctx.fillText("扫码体验 · 概率 / 博弈 / 风险管理", W / 2, y + 370);
    ctx.fillStyle = muted;
    ctx.font = "24px sans-serif";
    ctx.fillText("数据来源 Binance / Yahoo Finance · 仅供研究，不构成投资建议", W / 2, H - 80);

    return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  };

  const onShare = async () => {
    setBusy(true);
    setMsg("");
    try {
      const blob = await generate();
      if (!blob) {
        setMsg(t("share.fail"));
        return;
      }
      const file = new File([blob], "whale-hunt-capital.png", { type: "image/png" });
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      if (nav.canShare && nav.canShare({ files: [file] })) {
        await nav.share({ files: [file], title: "猎鲸资本 WHALE HUNT CAPITAL" });
      } else {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = "whale-hunt-capital.png";
        a.click();
        URL.revokeObjectURL(a.href);
        setMsg(t("share.saved"));
      }
    } catch {
      setMsg(t("share.fail"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <span style={{ display: "inline-flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
      <button type="button" className="btn" onClick={onShare} disabled={busy}>
        {busy ? t("share.busy") : t("share.button")}
      </button>
      {msg ? <span className="muted" style={{ fontSize: 13 }}>{msg}</span> : null}
      <span className="muted" style={{ fontSize: 13 }}>{locale === "zh" ? "生成行情卡片图，发朋友圈/群里拉票" : "Generate a market card image to share"}</span>
    </span>
  );
}
