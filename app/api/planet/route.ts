import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import { getSessionUser } from "@/lib/auth";
import { findBlockedCategory } from "@/lib/planet";

export const dynamic = "force-dynamic";

const TITLE_MAX = 60; // 标题最多 60 字
const CONTENT_MAX = 2000; // 正文最多 2000 字
const MIN_INTERVAL_MS = 60 * 1000; // 每人 1 分钟最多 1 帖
const DAILY_MAX = 20; // 每人每天最多 20 帖（按北京时间自然日）
const LIST_LIMIT = 100;

type PostRow = {
  id: string;
  member_id: string;
  title: string;
  content: string;
  status: string;
  created_at: string;
};

// 北京时间今天 00:00 对应的 UTC 时间（用于「每天」限流的起算点）。
function startOfTodayBeijing(): Date {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 1);
  return new Date(Date.UTC(get("year"), get("month") - 1, get("day"), -8, 0, 0));
}

async function listPosts(meId: string | null) {
  const db = getSupabaseAdmin();
  // 先发后审：列表返回待审核（pending）与已通过（approved）的帖子；
  // 已删除（deleted）的不再返回。
  const { data, error } = await db
    .from("planet_posts")
    .select("id, member_id, title, content, status, created_at")
    .in("status", ["pending", "approved"])
    .order("created_at", { ascending: false })
    .limit(LIST_LIMIT);
  if (error) throw error;
  const rows = (data ?? []) as PostRow[];
  const ids = [...new Set(rows.map((r) => r.member_id))];
  const names = new Map<string, string>();
  if (ids.length > 0) {
    const { data: members } = await db.from("members").select("id, username").in("id", ids);
    for (const m of members ?? []) names.set(m.id, (m as { username: string }).username);
  }
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    content: r.content,
    status: r.status,
    author: names.get(r.member_id) ?? "未知用户",
    createdAt: r.created_at,
    mine: meId !== null && r.member_id === meId,
  }));
}

// GET：公开返回帖子列表（含作者用户名、标题、内容、时间、状态）。
export async function GET() {
  try {
    const me = await getSessionUser().catch(() => null);
    return NextResponse.json({ posts: await listPosts(me?.id ?? null) });
  } catch {
    return NextResponse.json({ error: "读取帖子失败，请稍后再试" }, { status: 502 });
  }
}

// POST：发帖，必须登录。标题 ≤60 字、正文 ≤2000 字、必填；
// 先过关键词过滤（命中直接拒绝并说明类别）；再做每人限流（1 分钟 1 帖、每天 20 帖）。
// 通过后立即创建为 pending（待人工审核），同时立即对所有人可见。
export async function POST(req: Request) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "请先登录再发帖" }, { status: 401 });
    }
    const body = await req.json().catch(() => ({}));
    const title = String(body?.title ?? "").trim();
    const content = String(body?.content ?? "").trim();
    if (!title || !content) {
      return NextResponse.json({ error: "标题和正文都不能为空" }, { status: 400 });
    }
    if (title.length > TITLE_MAX) {
      return NextResponse.json({ error: `标题最多 ${TITLE_MAX} 字` }, { status: 400 });
    }
    if (content.length > CONTENT_MAX) {
      return NextResponse.json({ error: `正文最多 ${CONTENT_MAX} 字` }, { status: 400 });
    }
    const blocked = findBlockedCategory(`${title}\n${content}`);
    if (blocked) {
      return NextResponse.json(
        { error: `内容疑似包含${blocked}信息，不符合社区规则，请修改后重新发布` },
        { status: 400 },
      );
    }

    const db = getSupabaseAdmin();
    const now = Date.now();

    // 1 分钟 1 帖
    const { data: recent } = await db
      .from("planet_posts")
      .select("id")
      .eq("member_id", user.id)
      .gt("created_at", new Date(now - MIN_INTERVAL_MS).toISOString())
      .limit(1);
    if (recent && recent.length > 0) {
      return NextResponse.json({ error: "发帖太频繁，请 60 秒后再试" }, { status: 429 });
    }

    // 每天最多 20 帖
    const { count } = await db
      .from("planet_posts")
      .select("id", { count: "exact", head: true })
      .eq("member_id", user.id)
      .gte("created_at", startOfTodayBeijing().toISOString());
    if ((count ?? 0) >= DAILY_MAX) {
      return NextResponse.json({ error: "今天发帖已达上限（20 帖），明天再来" }, { status: 429 });
    }

    const { data: inserted, error } = await db
      .from("planet_posts")
      .insert({ member_id: user.id, title, content, status: "pending" })
      .select("id, title, content, status, created_at")
      .single();
    if (error || !inserted) throw error ?? new Error("发帖失败");
    return NextResponse.json({
      ok: true,
      post: {
        id: inserted.id,
        title: inserted.title,
        content: inserted.content,
        status: inserted.status,
        author: user.username,
        createdAt: inserted.created_at,
        mine: true,
      },
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    if (msg.includes("Supabase 未配置")) {
      return NextResponse.json({ error: "服务未配置，请联系站长" }, { status: 503 });
    }
    return NextResponse.json({ error: "发帖失败，请稍后再试" }, { status: 502 });
  }
}
