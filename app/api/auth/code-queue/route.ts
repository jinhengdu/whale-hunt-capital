import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";

export const dynamic = "force-dynamic";

// 验证码发送队列读取接口：供站长的 Muse 发码定时任务调用（每分钟取队）。
// 鉴权：请求头 x-code-issue-secret 必须等于环境变量 CODE_ISSUE_SECRET。
// 未配置 CODE_ISSUE_SECRET 时一律返回 503（发码接口不可用）。
// 注意：CODE_ISSUE_SECRET 只放在 Vercel 环境变量里，绝不写进代码或提交到 Git。

function checkSecret(req: Request): "ok" | "unconfigured" | "forbidden" {
  const expected = process.env.CODE_ISSUE_SECRET;
  if (!expected) return "unconfigured";
  const got = Buffer.from(req.headers.get("x-code-issue-secret") ?? "");
  const want = Buffer.from(expected);
  if (got.length !== want.length) return "forbidden";
  return crypto.timingSafeEqual(got, want) ? "ok" : "forbidden";
}

function authError(auth: "unconfigured" | "forbidden") {
  if (auth === "unconfigured") {
    return NextResponse.json({ error: "发码接口未配置" }, { status: 503 });
  }
  return NextResponse.json({ error: "无权访问" }, { status: 403 });
}

// GET：返回待发送的验证码请求（每组 email+purpose 只保留最新一条，
// 更早的 pending 行顺手标为 superseded）。按 created_at 升序。
export async function GET(req: Request) {
  const auth = checkSecret(req);
  if (auth !== "ok") return authError(auth);
  try {
    const db = getSupabaseAdmin();
    const { data, error } = await db
      .from("code_requests")
      .select("id, email, purpose, created_at")
      .eq("status", "pending")
      .order("created_at", { ascending: true })
      .limit(100);
    if (error) throw error;
    const rows = data ?? [];
    // 同一 (email, purpose) 只保留最新一条
    const latestByKey = new Map<string, (typeof rows)[number]>();
    for (const r of rows) {
      latestByKey.set(`${r.email}\n${r.purpose}`, r);
    }
    const latest = [...latestByKey.values()];
    const supersededIds = rows
      .filter((r) => !latest.some((l) => l.id === r.id))
      .map((r) => r.id);
    if (supersededIds.length > 0) {
      await db
        .from("code_requests")
        .update({ status: "superseded", processed_at: new Date().toISOString() })
        .in("id", supersededIds)
        .eq("status", "pending");
    }
    return NextResponse.json({
      requests: latest.map((r) => ({
        id: r.id,
        email: r.email,
        purpose: r.purpose,
        createdAt: r.created_at,
      })),
    });
  } catch {
    return NextResponse.json({ error: "读取验证码队列失败" }, { status: 502 });
  }
}
