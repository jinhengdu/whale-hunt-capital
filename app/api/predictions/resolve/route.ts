import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import { getSessionUser } from "@/lib/auth";

// 判定一条观点：对 / 错 / 未决。原始预测内容不改写，只更新结果字段。
// 仅限 role=internal 的内部研究账号。
export async function POST(req: Request) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
    if (user.role !== "internal") {
      return NextResponse.json({ error: "仅内部研究账号可判定观点" }, { status: 403 });
    }
    const b = await req.json().catch(() => ({}));
    const id = String(b?.id ?? "");
    const outcome = String(b?.outcome ?? "");
    if (!id || id.length > 100 || !["correct", "wrong", "pending"].includes(outcome)) {
      return NextResponse.json({ error: "参数不正确" }, { status: 400 });
    }
    const db = getSupabaseAdmin();
    const { error } = await db
      .from("predictions")
      .update({ outcome, result: outcome === "pending" ? "pending" : outcome })
      .eq("id", id);
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "判定观点失败" }, { status: 502 });
  }
}
