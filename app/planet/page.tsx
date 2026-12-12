"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useLanguage, type DictKey } from "@/lib/i18n";

type Post = {
  id: string;
  title: string;
  content: string;
  status: string;
  author: string;
  createdAt: string;
  mine: boolean;
};

const RULES: DictKey[] = [
  "planet.rule1",
  "planet.rule2",
  "planet.rule3",
  "planet.rule4",
  "planet.rule5",
  "planet.rule6",
  "planet.rule7",
];

export default function Planet() {
  const { t, locale } = useLanguage();
  const [posts, setPosts] = useState<Post[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [me, setMe] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");
  const [submitting, setSubmitting] = useState(false);

  function formatTime(iso: string): string {
    try {
      return new Date(iso).toLocaleString(locale === "zh" ? "zh-CN" : "en-US", {
        timeZone: "Asia/Shanghai",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch {
      return iso;
    }
  }

  const load = useCallback(async () => {
    try {
      const [pr, mr] = await Promise.all([fetch("/api/planet"), fetch("/api/auth/me")]);
      const pd = await pr.json();
      const md = await mr.json();
      setPosts(pd.posts ?? []);
      setMe(md.user?.username ?? null);
    } catch {
      // 读取失败时页面仍展示规则与发帖框
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function submit() {
    setError("");
    setOk("");
    if (!title.trim() || !content.trim()) {
      setError(t("planet.empty"));
      return;
    }
    setSubmitting(true);
    try {
      const r = await fetch("/api/planet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, content }),
      });
      const d = await r.json();
      if (!r.ok) {
        setError(d.error ?? t("planet.fail"));
        return;
      }
      setTitle("");
      setContent("");
      setOk(t("planet.posted"));
      if (d.post) setPosts((p) => [d.post, ...p]);
    } catch {
      setError(t("planet.failRetry"));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="container">
      <div className="page-head">
        <div className="eyebrow">WHC PLANET</div>
        <h1>{t("planet.title")}</h1>
        <p>{t("planet.intro")}</p>
      </div>

      <div className="section">
        <div className="section-head">
          <div>
            <div className="eyebrow">COMMUNITY RULES</div>
            <h2>{t("planet.rules")}</h2>
          </div>
        </div>
        <div className="card">
          {RULES.map((key) => (
            <p key={key} style={{ marginBottom: 8 }}>
              · {t(key)}
            </p>
          ))}
        </div>
      </div>

      <div className="section">
        <div className="section-head">
          <div>
            <div className="eyebrow">NEW POST</div>
            <h2>{t("planet.newPost")}</h2>
          </div>
        </div>
        {me === null ? (
          <div className="card">
            <p>{t("planet.needLogin")}</p>
            <div style={{ marginTop: 14 }}>
              <Link href="/auth" className="btn">
                {t("planet.goLogin")}
              </Link>
            </div>
          </div>
        ) : (
          <div className="card">
            <label className="label">{t("planet.titleLabel")}</label>
            <input
              className="input"
              value={title}
              maxLength={60}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t("planet.titlePh")}
            />
            <label className="label">{t("planet.bodyLabel")}</label>
            <textarea
              className="input"
              value={content}
              maxLength={2000}
              rows={5}
              style={{ resize: "vertical", fontFamily: "inherit", lineHeight: 1.8 }}
              onChange={(e) => setContent(e.target.value)}
              placeholder={t("planet.bodyPh")}
            />
            <div className="muted" style={{ fontSize: 12, marginBottom: 12 }}>
              {t("planet.count", { a: title.length, b: content.length })}
            </div>
            {error ? <div className="auth-error">{error}</div> : null}
            {ok ? <div className="auth-ok">{ok}</div> : null}
            <button className="btn" onClick={submit} disabled={submitting}>
              {submitting ? t("planet.posting") : t("planet.post")}
            </button>
          </div>
        )}
      </div>

      <div className="section">
        <div className="section-head">
          <div>
            <div className="eyebrow">DISCUSSIONS</div>
            <h2>{t("planet.discussions")}</h2>
          </div>
          <span className="tag">{t("planet.reviewFirst")}</span>
        </div>
        {!loaded ? (
          <p className="loading">{t("planet.loading")}</p>
        ) : posts.length === 0 ? (
          <div className="card">
            <p>{t("planet.none")}</p>
          </div>
        ) : (
          <div className="grid">
            {posts.map((p) => (
              <div className="card" key={p.id}>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 10,
                    flexWrap: "wrap",
                  }}
                >
                  <span className="metric-label">
                    {p.author.includes("@") ? `${p.author.slice(0, 3)}***` : p.author} · {formatTime(p.createdAt)}
                  </span>
                  {p.status === "pending" && p.mine ? <span className="tag">{t("planet.pending")}</span> : null}
                </div>
                <h3>{p.title}</h3>
                <p style={{ whiteSpace: "pre-wrap" }}>{p.content}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
