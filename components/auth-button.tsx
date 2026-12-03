"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useLanguage, LangSwitch } from "@/lib/i18n";

type Me = { username: string; email: string; role: string } | null;

// 顶栏登录状态 + 语言切换：未登录时语言切换在登录按钮旁；
// 已登录时语言切换在用户名那一行的右边，挨着「退出」按钮。
export function AuthButton() {
  const { t } = useLanguage();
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
      <span style={{ display: "flex", gap: 10, alignItems: "center", flexShrink: 0 }}>
        <LangSwitch />
        <Link href="/auth" className="btn secondary" style={{ whiteSpace: "nowrap" }}>
          {t("auth.loginSignup")}
        </Link>
      </span>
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
        {t("auth.logout")}
      </button>
      <LangSwitch />
    </span>
  );
}
