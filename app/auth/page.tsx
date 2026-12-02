"use client";
import { useState, useEffect } from "react";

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
  const [captchaId, setCaptchaId] = useState("");
  const [captchaSvg, setCaptchaSvg] = useState("");
  const [captchaAnswer, setCaptchaAnswer] = useState("");

  // 注册页图形验证码：点图换一张
  const loadCaptcha = async () => {
    try {
      const r = await fetch("/api/auth/captcha", { cache: "no-store" });
      const d = await r.json();
      if (d.id && d.svg) {
        setCaptchaId(d.id);
        setCaptchaSvg(d.svg);
      }
    } catch {
      // 获取失败不阻塞提交按钮，发送时服务端还会再校验
    }
  };

  useEffect(() => {
    if (tab === "register" && !captchaId) loadCaptcha();
  }, [tab]);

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
      setError("请先填写邮箱");
      return;
    }
    // 注册：先过图形验证码（防机器人批量注册），再发邮箱验证码
    if (purpose === "register" && !captchaAnswer.trim()) {
      setError("请先输入图形验证码");
      return;
    }
    setBusy(true);
    try {
      const d = await postJson(
        "/api/auth/request-code",
        purpose === "register" ? { email, purpose, captchaId, captchaAnswer } : { email, purpose },
      );
      if (d.error) {
        setError(d.error);
        // 图形验证码报错（错了/过期/次数过多）：清空答案并自动换一张
        if (
          purpose === "register" &&
          (d.error.includes("图形验证码") ||
            d.error.includes("验证码错误") ||
            d.error.includes("验证码已失效"))
        ) {
          setCaptchaAnswer("");
          loadCaptcha();
        }
      } else {
        setOkMsg("验证码已发送到你的邮箱，10 分钟内有效");
        startCountdown();
      }
    } catch {
      setError("服务暂不可用，请稍后再试");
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
      if (d.registered) setError("该邮箱已注册，无法重复注册");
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
      setError("服务暂不可用，请稍后再试");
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
      setError("服务暂不可用，请稍后再试");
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
        setOkMsg("密码已重置，请用新密码登录");
        setTab("login");
        setAccount(email);
      }
    } catch {
      setError("服务暂不可用，请稍后再试");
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
        <h1>登录 / 注册</h1>
        <p>使用邮箱注册账号。验证码由站长的 Gmail 发出，密码只存加盐哈希。</p>
      </div>
      <div className="card" style={{ maxWidth: 520 }}>
        <div className="auth-tabs">
          {(["login", "register", "forgot"] as Tab[]).map((t) => (
            <button
              key={t}
              className={"auth-tab" + (tab === t ? " active" : "")}
              onClick={() => {
                setTab(t);
                setError("");
                setOkMsg("");
              }}
            >
              {t === "login" ? "登录" : t === "register" ? "注册" : "忘记密码"}
            </button>
          ))}
        </div>

        {tab === "login" && (
          <div>
            <label className="label">注册邮箱或用户名</label>
            <input className="input" value={account} onChange={(e) => setAccount(e.target.value)} placeholder="邮箱或用户名" />
            <label className="label">登录密码</label>
            <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="登录密码" />
            <button className="btn" disabled={busy} onClick={doLogin}>登录</button>
            <p className="muted" style={{ marginTop: 14 }}>
              还没有账号？<button className="auth-link" onClick={() => setTab("register")}>去注册</button>
            </p>
          </div>
        )}

        {tab === "register" && (
          <div>
            <label className="label">邮箱</label>
            <input
              className="input"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setEmailRegistered(false);
              }}
              onBlur={checkEmail}
              placeholder="用于接收验证码"
            />
            <label className="label">图形验证码</label>
            <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
              {captchaSvg ? (
                <img
                  src={`data:image/svg+xml;utf8,${encodeURIComponent(captchaSvg)}`}
                  alt="图形验证码，点击换一张"
                  title="点击换一张"
                  onClick={loadCaptcha}
                  style={{ height: 44, cursor: "pointer", borderRadius: 6, border: "1px solid #2a3a52", margin: "8px 0 15px" }}
                />
              ) : (
                <button className="btn secondary" onClick={loadCaptcha} style={{ whiteSpace: "nowrap", margin: "8px 0 15px" }}>
                  获取验证码图
                </button>
              )}
              <input
                className="input"
                style={{ margin: 0 }}
                value={captchaAnswer}
                onChange={(e) => setCaptchaAnswer(e.target.value)}
                placeholder="输入图中 5 位字符"
                maxLength={5}
              />
            </div>
            <label className="label">验证码</label>
            <div style={{ display: "flex", gap: 10 }}>
              <input className="input" style={{ margin: 0 }} value={code} onChange={(e) => setCode(e.target.value)} placeholder="6 位验证码" inputMode="numeric" />
              <button className="btn secondary" disabled={busy || countdown > 0 || emailRegistered} onClick={() => sendCode("register")} style={{ whiteSpace: "nowrap", margin: "8px 0 15px" }}>
                {countdown > 0 ? `${countdown} 秒后重发` : "发送验证码"}
              </button>
            </div>
            <label className="label">用户名</label>
            <input className="input" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="2–20 个字符" />
            <label className="label">登录密码（至少 8 位）</label>
            <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="至少 8 位" />
            <button className="btn" disabled={busy || emailRegistered} onClick={doRegister}>注册并登录</button>
            {emailRegistered && (
              <p className="auth-error">
                该邮箱已注册，无法重复注册。
                <button className="auth-link" onClick={goLogin}>用这个邮箱去登录</button>
              </p>
            )}
          </div>
        )}

        {tab === "forgot" && (
          <div>
            <label className="label">注册邮箱</label>
            <input className="input" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="注册时用的邮箱" />
            <label className="label">重置验证码</label>
            <div style={{ display: "flex", gap: 10 }}>
              <input className="input" style={{ margin: 0 }} value={code} onChange={(e) => setCode(e.target.value)} placeholder="6 位验证码" inputMode="numeric" />
              <button className="btn secondary" disabled={busy || countdown > 0} onClick={() => sendCode("reset")} style={{ whiteSpace: "nowrap", margin: "8px 0 15px" }}>
                {countdown > 0 ? `${countdown} 秒后重发` : "发送验证码"}
              </button>
            </div>
            <label className="label">新密码（至少 8 位）</label>
            <input className="input" type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="新密码" />
            <button className="btn" disabled={busy} onClick={doReset}>重置密码</button>
          </div>
        )}

        {error && <p className="auth-error">{error}</p>}
        {okMsg && <p className="auth-ok">{okMsg}</p>}
        <div className="notice">注册发送邮箱验证码前需先通过图形验证码（本站自研，点图可换一张）；邮箱验证码 10 分钟内有效，错 5 次作废；同一邮箱 60 秒内只能发送一次。一个邮箱只能注册一个账号。</div>
      </div>
    </div>
  );
}
