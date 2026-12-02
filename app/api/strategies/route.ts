import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import { getSessionUser } from "@/lib/auth";

// 交易策略：读取公开列表；撰写/编辑仅限 role=internal 的内部研究账号。
// 内部账号不在公开站创建，由站长在后台数据库配好。
const COLUMNS = "id, name, family, basis, conditions, entry_rules, exit_rules, invalidation, position_rules, stop_rules, performance_note, updated_at";

async function requireInternal() {
  const user = await getSessionUser();
  if (!user) return { error: NextResponse.json({ error: "请先登录" }, { status: 401 }) };
  if (user.role !== "internal") {
    return { error: NextResponse.json({ error: "仅内部研究账号可编辑策略" }, { status: 403 }) };
  }
  return { user };
}

export async function GET() {
  try {
    const db = getSupabaseAdmin();
    const { data, error } = await db.from("strategies").select(COLUMNS).order("name");
    if (error) throw error;
    return NextResponse.json({ items: data ?? [] });
  } catch {
    return NextResponse.json({ error: "读取策略失败" }, { status: 502 });
  }
}

export async function POST(req: Request) {
  try {
    const gate = await requireInternal();
    if ("error" in gate) return gate.error;
    const b = await req.json().catch(() => ({}));
    const fields = ["name", "family", "basis", "conditions", "entry_rules", "exit_rules", "invalidation", "position_rules", "stop_rules", "performance_note"];
    const row: Record<string, string> = {};
    for (const f of fields) row[f] = typeof b?.[f] === "string" ? b[f] : "";
    if (!row.name) return NextResponse.json({ error: "策略名称必填" }, { status: 400 });
    const db = getSupabaseAdmin();
    const { data, error } = await db.from("strategies").insert(row).select("id").single();
    if (error) throw error;
    return NextResponse.json({ ok: true, id: data.id });
  } catch {
    return NextResponse.json({ error: "保存策略失败" }, { status: 502 });
  }
}

export async function PATCH(req: Request) {
  try {
    const gate = await requireInternal();
    if ("error" in gate) return gate.error;
    const b = await req.json().catch(() => ({}));
    const id = String(b?.id ?? "");
    if (!id) return NextResponse.json({ error: "缺少 id" }, { status: 400 });
    const fields = ["name", "family", "basis", "conditions", "entry_rules", "exit_rules", "invalidation", "position_rules", "stop_rules", "performance_note"];
    const row: Record<string, string> = { updated_at: new Date().toISOString() };
    for (const f of fields) if (typeof b?.[f] === "string") row[f] = b[f];
    const db = getSupabaseAdmin();
    const { error } = await db.from("strategies").update(row).eq("id", id);
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "更新策略失败" }, { status: 502 });
  }
}

export async function DELETE(req: Request) {
  try {
    const gate = await requireInternal();
    if ("error" in gate) return gate.error;
    const b = await req.json().catch(() => ({}));
    const id = String(b?.id ?? "");
    if (!id) return NextResponse.json({ error: "缺少 id" }, { status: 400 });
    const db = getSupabaseAdmin();
    const { error } = await db.from("strategies").delete().eq("id", id);
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "删除策略失败" }, { status: 502 });
  }
}
