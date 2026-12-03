"use client";
import { useState } from "react";
import { useLanguage } from "@/lib/i18n";

type Tab = "login" | "register" | "forgot";

async function postJson(url: string, body: Record<string, string>) {
  const r = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return r.json() as Promise<{ ok?: boolean; error?: string; registered?: boolean; user?: { username: string } }>;
}

export default function AuthPage() {
  const { t } = useLanguage();
  const [tab, setTab] = useState<Tab>("login");
  const [account, setAccount] = useState("");
  const [password, setPassword] = useState("");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [username, setUsername] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [error, setError] = useState("");
  const [okMsg, setOkMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [emailRegistered, setEmailRegistered] = useState(false);

  const startCountdown = () => {
    setCountdown(60);
    const t = setInterval(() => {
      setCountdown((c) => {
        if (c <= 1) {
          clearInterval(t);
          return 0;
        }
        return c - 1;
      });
    }, 1000);
  };

  const sendCode = async (purpose: "register" | "reset") => {
    setError("");
    setOkMsg("");
    if (!email.trim()) {
      setError(t("authPage.needEmail"));
      return;
    }
    setBusy(true);
    try {
      const d = await postJson("/api/auth/request-code", { email, purpose });
      if (d.error) {
        setError(d.error);
      } else {
        setOkMsg(t("authPage.codeSent"));
        startCountdown();
      }
    } catch {
      setError(t("authPage.unavailable"));
    } finally {
      setBusy(false);
    }
  };

  // 注册页：邮箱填完失焦即查重；已注册直接提示并禁用发码与注册
  const checkEmail = async () => {
    if (tab !== "register" || !email.trim()) return;
    try {
      const d = await postJson("/api/auth/check-email", { email });
      setEmailRegistered(!!d.registered);
      if (d.registered) setError(t("authPage.emailRegistered"));
      else setError("");
    } catch {
      // 查重失败不阻塞提交，服务端提交时还会再查一次
    }
  };

  const doLogin = async () => {
    setError("");
    setBusy(true);
    try {
      const d = await postJson("/api/auth/login", { account, password });
      if (d.error) setError(d.error);
      else window.location.href = "/";
    } catch {
      setError(t("authPage.unavailable"));
    } finally {
      setBusy(false);
    }
  };

  const doRegister = async () => {
    setError("");
    setBusy(true);
    try {
      const d = await postJson("/api/auth/register", { email, code, username, password });
      if (d.error) setError(d.error);
      else window.location.href = "/";
    } catch {
      setError(t("authPage.unavailable"));
    } finally {
      setBusy(false);
    }
  };

  const doReset = async () => {
    setError("");
    setBusy(true);
    try {
      const d = await postJson("/api/auth/reset-password", { email, code, newPassword });
      if (d.error) {
        setError(d.error);
      } else {
        setOkMsg(t("authPage.resetDone"));
        setTab("login");
        setAccount(email);
      }
    } catch {
      setError(t("authPage.unavailable"));
    } finally {
      setBusy(false);
    }
  };

  const goLogin = () => {
    setError("");
    setOkMsg("");
    setAccount(email);
    setTab("login");
  };

  return (
    <div className="container">
      <div className="page-head">
        <div className="eyebrow">WHC ACCOUNT</div>
        <h1>{t("authPage.title")}</h1>
        <p>{t("authPage.intro")}</p>
      </div>
      <div className="card" style={{ maxWidth: 520 }}>
        <div className="auth-tabs">
          {(["login", "register", "forgot"] as Tab[]).map((tb) => (
            <button
              key={tb}
              className={"auth-tab" + (tab === tb ? " active" : "")}
              onClick={() => {
                setTab(tb);
                setError("");
                setOkMsg("");
              }}
            >
              {tb === "login" ? t("authPage.tabLogin") : tb === "register" ? t("authPage.tabRegister") : t("authPage.tabForgot")}
            </button>
          ))}
        </div>

        {tab === "login" && (
          <div>
            <label className="label">{t("authPage.account")}</label>
            <input className="input" value={account} onChange={(e) => setAccount(e.target.value)} placeholder={t("authPage.accountPh")} />
            <label className="label">{t("authPage.password")}</label>
            <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={t("authPage.passwordPh")} />
            <button className="btn" disabled={busy} onClick={doLogin}>{t("authPage.loginBtn")}</button>
            <p className="muted" style={{ marginTop: 14 }}>
              {t("authPage.noAccount")}<button className="auth-link" onClick={() => setTab("register")}>{t("authPage.goRegister")}</button>
            </p>
          </div>
        )}

        {tab === "register" && (
          <div>
            <label className="label">{t("authPage.email")}</label>
            <input
              className="input"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setEmailRegistered(false);
              }}
              onBlur={checkEmail}
              placeholder={t("authPage.emailPh")}
            />
            <label className="label">{t("authPage.code")}</label>
            <div style={{ display: "flex", gap: 10 }}>
              <input className="input" style={{ margin: 0 }} value={code} onChange={(e) => setCode(e.target.value)} placeholder={t("authPage.codePh")} inputMode="numeric" />
              <button className="btn secondary" disabled={busy || countdown > 0 || emailRegistered} onClick={() => sendCode("register")} style={{ whiteSpace: "nowrap", margin: "8px 0 15px" }}>
                {countdown > 0 ? t("authPage.resendIn", { n: countdown }) : t("authPage.sendCode")}
              </button>
            </div>
            <label className="label">{t("authPage.username")}</label>
            <input className="input" value={username} onChange={(e) => setUsername(e.target.value)} placeholder={t("authPage.usernamePh")} />
            <label className="label">{t("authPage.newPassword")}</label>
            <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={t("authPage.newPasswordPh")} />
            <button className="btn" disabled={busy || emailRegistered} onClick={doRegister}>{t("authPage.registerBtn")}</button>
            {emailRegistered && (
              <p className="auth-error">
                {t("authPage.registered")}
                <button className="auth-link" onClick={goLogin}>{t("authPage.goLogin")}</button>
              </p>
            )}
          </div>
        )}

        {tab === "forgot" && (
          <div>
            <label className="label">{t("authPage.regEmail")}</label>
            <input className="input" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t("authPage.regEmailPh")} />
            <label className="label">{t("authPage.resetCode")}</label>
            <div style={{ display: "flex", gap: 10 }}>
              <input className="input" style={{ margin: 0 }} value={code} onChange={(e) => setCode(e.target.value)} placeholder={t("authPage.codePh")} inputMode="numeric" />
              <button className="btn secondary" disabled={busy || countdown > 0} onClick={() => sendCode("reset")} style={{ whiteSpace: "nowrap", margin: "8px 0 15px" }}>
                {countdown > 0 ? t("authPage.resendIn", { n: countdown }) : t("authPage.sendCode")}
              </button>
            </div>
            <label className="label">{t("authPage.resetPassword")}</label>
            <input className="input" type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder={t("authPage.resetPasswordPh")} />
            <button className="btn" disabled={busy} onClick={doReset}>{t("authPage.resetBtn")}</button>
          </div>
        )}

        {error && <p className="auth-error">{error}</p>}
        {okMsg && <p className="auth-ok">{okMsg}</p>}
        <div className="notice">{t("authPage.notice")}</div>
      </div>
    </div>
  );
}
