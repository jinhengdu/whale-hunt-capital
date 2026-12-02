"use client";
import { useEffect, useState } from "react";
import Link from "next/link";

type Me = { username: string; email: string; role: string } | null;

// 顶栏登录状态：未登录显示「登录 / 注册」，已登录显示用户名与退出按钮。
export function AuthButton() {
  const [me, setMe] = useState<Me | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((d) => {
        setMe(d.user ?? null);
        setLoaded(true);
      })
      .catch(() => setLoaded(true));
  }, []);

  if (!loaded) return <span className="top-status">…</span>;
  if (!me) {
    return (
      <Link href="/auth" className="btn secondary" style={{ whiteSpace: "nowrap" }}>
        登录 / 注册
      </Link>
    );
  }
  return (
    <span style={{ display: "flex", gap: 10, alignItems: "center", flexShrink: 0 }}>
      <span className="top-status" style={{ display: "inline" }}>
        {me.username}
      </span>
      <button
        className="btn secondary"
        style={{ padding: "9px 12px", whiteSpace: "nowrap" }}
        onClick={async () => {
          await fetch("/api/auth/logout", { method: "POST" });
          window.location.href = "/";
        }}
      >
        退出
      </button>
    </span>
  );
}
