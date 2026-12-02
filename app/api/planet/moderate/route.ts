import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";

export const dynamic = "force-dynamic";

// 星球讨论区审核接口：供站长定时审核任务调用（目标：发帖后 5 分钟内完成审核）。
// 鉴权：请求头 x-planet-moderate-secret 必须等于环境变量 MODERATION_SECRET。
// 未配置 MODERATION_SECRET 时一律返回 503（审核接口不可用）。
// 注意：MODERATION_SECRET 只放在 Vercel 环境变量里，绝不写进代码或提交到 Git。

function checkSecret(req: Request): "ok" | "unconfigured" | "forbidden" {
  const expected = process.env.MODERATION_SECRET;
  if (!expected) return "unconfigured";
  const got = Buffer.from(req.headers.get("x-planet-moderate-secret") ?? "");
  const want = Buffer.from(expected);
  if (got.length !== want.length) return "forbidden";
  return crypto.timingSafeEqual(got, want) ? "ok" : "forbidden";
}

function authError(auth: "unconfigured" | "forbidden") {
  if (auth === "unconfigured") {
    return NextResponse.json({ error: "审核接口未配置" }, { status: 503 });
  }
  return NextResponse.json({ error: "无权访问" }, { status: 403 });
}

// GET：返回待审核（pending）帖子列表（最早的在前，便于按 5 分钟时限优先处理）。
export async function GET(req: Request) {
  const auth = checkSecret(req);
  if (auth !== "ok") return authError(auth);
  try {
    const db = getSupabaseAdmin();
    const { data, error } = await db
      .from("planet_posts")
      .select("id, member_id, title, content, status, created_at")
      .eq("status", "pending")
      .order("created_at", { ascending: true })
      .limit(100);
    if (error) throw error;
    const rows = data ?? [];
    const ids = [...new Set(rows.map((r) => r.member_id))];
    const names = new Map<string, string>();
    if (ids.length > 0) {
      const { data: members } = await db.from("members").select("id, username").in("id", ids);
      for (const m of members ?? []) names.set(m.id, (m as { username: string }).username);
    }
    return NextResponse.json({
      posts: rows.map((r) => ({
        id: r.id,
        title: r.title,
        content: r.content,
        status: r.status,
        author: names.get(r.member_id) ?? "未知用户",
        createdAt: r.created_at,
      })),
    });
  } catch {
    return NextResponse.json({ error: "读取待审核帖子失败" }, { status: 502 });
  }
}

// POST：{ id, action: "approve" | "delete", reason? }
// approve → approved + reviewed_at；delete → deleted + delete_reason + reviewed_at。
// 只处理仍为 pending 的帖子，已审核过的不再重复处理。
export async function POST(req: Request) {
  const auth = checkSecret(req);
  if (auth !== "ok") return authError(auth);
  try {
    const body = await req.json().catch(() => ({}));
    const id = String(body?.id ?? "");
    const action = body?.action;
    if (!id || (action !== "approve" && action !== "delete")) {
      return NextResponse.json({ error: "参数不正确" }, { status: 400 });
    }
    const db = getSupabaseAdmin();
    const patch =
      action === "approve"
        ? { status: "approved", reviewed_at: new Date().toISOString() }
        : {
            status: "deleted",
            delete_reason: String(body?.reason ?? "").slice(0, 200) || null,
            reviewed_at: new Date().toISOString(),
          };
    const { data, error } = await db
      .from("planet_posts")
      .update(patch)
      .eq("id", id)
      .eq("status", "pending")
      .select("id")
      .maybeSingle();
    if (error) throw error;
    if (!data) {
      return NextResponse.json({ error: "该帖子不存在或已审核过" }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "审核失败，请稍后再试" }, { status: 502 });
  }
}
