import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import { getSessionUser } from "@/lib/auth";

// 研究报告：公开（public）对所有人可见；仅登录可见（internal）仅内部研究账号可见。
// 撰写/编辑/删除仅限 role=internal 的内部研究账号（内部账号由站长在后台配好，公开站不提供创建入口）。
const COLUMNS = "id, kind, title, body, visibility, author_member_id, event_date, created_at, updated_at";

// kind 只允许这 8 类（与终端一致）；标题/正文长度上限；event_date 须为 YYYY-MM-DD。
const KINDS = new Set(["daily", "weekly", "monthly", "fomc", "nfp", "metals", "case", "macro"]);
const TITLE_MAX = 200;
const BODY_MAX = 100000;

function isValidEventDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  return !Number.isNaN(Date.parse(s));
}

async function requireInternal() {
  const user = await getSessionUser();
  if (!user) return { error: NextResponse.json({ error: "请先登录" }, { status: 401 }) };
  if (user.role !== "internal") {
    return { error: NextResponse.json({ error: "仅内部研究账号可撰写报告" }, { status: 403 }) };
  }
  return { user };
}

export async function GET() {
  try {
    const user = await getSessionUser();
    const db = getSupabaseAdmin();
    let q = db.from("reports").select(COLUMNS).order("created_at", { ascending: false });
    if (!user || user.role !== "internal") q = q.eq("visibility", "public");
    const { data, error } = await q;
    if (error) throw error;
    return NextResponse.json({ items: data ?? [] });
  } catch {
    return NextResponse.json({ error: "读取报告失败" }, { status: 502 });
  }
}

export async function POST(req: Request) {
  try {
    const gate = await requireInternal();
    if ("error" in gate) return gate.error;
    const b = await req.json().catch(() => ({}));
    const title = String(b?.title ?? "").trim();
    const body = String(b?.body ?? "");
    if (!title) return NextResponse.json({ error: "标题必填" }, { status: 400 });
    if (title.length > TITLE_MAX) {
      return NextResponse.json({ error: `标题最多 ${TITLE_MAX} 字` }, { status: 400 });
    }
    if (body.length > BODY_MAX) {
      return NextResponse.json({ error: `正文最多 ${BODY_MAX} 字` }, { status: 400 });
    }
    const kind = String(b?.kind ?? "daily");
    if (!KINDS.has(kind)) {
      return NextResponse.json({ error: "报告类型不正确" }, { status: 400 });
    }
    const visibility = b?.visibility === "internal" ? "internal" : "public";
    const event_date = typeof b?.event_date === "string" && b.event_date ? b.event_date : null;
    if (event_date !== null && !isValidEventDate(event_date)) {
      return NextResponse.json({ error: "日期格式不正确（应为 YYYY-MM-DD）" }, { status: 400 });
    }
    const db = getSupabaseAdmin();
    const { data, error } = await db
      .from("reports")
      .insert({ kind, title, body, visibility, author_member_id: gate.user.id, event_date })
      .select("id")
      .single();
    if (error) throw error;
    return NextResponse.json({ ok: true, id: data.id });
  } catch {
    return NextResponse.json({ error: "保存报告失败" }, { status: 502 });
  }
}

export async function PATCH(req: Request) {
  try {
    const gate = await requireInternal();
    if ("error" in gate) return gate.error;
    const b = await req.json().catch(() => ({}));
    const id = String(b?.id ?? "");
    if (!id) return NextResponse.json({ error: "缺少 id" }, { status: 400 });
    const row: Record<string, string | null> = { updated_at: new Date().toISOString() };
    for (const f of ["kind", "title", "body"]) if (typeof b?.[f] === "string") row[f] = b[f];
    if (id.length > 100) return NextResponse.json({ error: "参数不正确" }, { status: 400 });
    if (row.kind !== undefined && typeof row.kind === "string" && !KINDS.has(row.kind)) {
      return NextResponse.json({ error: "报告类型不正确" }, { status: 400 });
    }
    if (row.title !== undefined && typeof row.title === "string" && (row.title.length === 0 || row.title.length > TITLE_MAX)) {
      return NextResponse.json({ error: `标题为 1–${TITLE_MAX} 字` }, { status: 400 });
    }
    if (row.body !== undefined && typeof row.body === "string" && row.body.length > BODY_MAX) {
      return NextResponse.json({ error: `正文最多 ${BODY_MAX} 字` }, { status: 400 });
    }
    if (b?.visibility === "public" || b?.visibility === "internal") row.visibility = b.visibility;
    if (typeof b?.event_date === "string") {
      if (b.event_date && !isValidEventDate(b.event_date)) {
        return NextResponse.json({ error: "日期格式不正确（应为 YYYY-MM-DD）" }, { status: 400 });
      }
      row.event_date = b.event_date || null;
    }
    const db = getSupabaseAdmin();
    const { error } = await db.from("reports").update(row).eq("id", id);
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "更新报告失败" }, { status: 502 });
  }
}

export async function DELETE(req: Request) {
  try {
    const gate = await requireInternal();
    if ("error" in gate) return gate.error;
    const b = await req.json().catch(() => ({}));
    const id = String(b?.id ?? "");
    if (!id || id.length > 100) return NextResponse.json({ error: "缺少 id" }, { status: 400 });
    const db = getSupabaseAdmin();
    const { error } = await db.from("reports").delete().eq("id", id);
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "删除报告失败" }, { status: 502 });
  }
}
