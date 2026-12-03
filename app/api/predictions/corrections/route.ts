import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import { getSessionUser } from "@/lib/auth";

// 给一条已发布观点追加修正记录（原始预测本身不改写）。
// 仅限 role=internal 的内部研究账号。
export async function POST(req: Request) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
    if (user.role !== "internal") {
      return NextResponse.json({ error: "仅内部研究账号可追加修正" }, { status: 403 });
    }
    const b = await req.json().catch(() => ({}));
    const prediction_id = String(b?.prediction_id ?? "");
    const note = String(b?.note ?? "").trim();
    if (!prediction_id || !note) return NextResponse.json({ error: "参数不正确" }, { status: 400 });
    if (prediction_id.length > 100) {
      return NextResponse.json({ error: "参数不正确" }, { status: 400 });
    }
    if (note.length > 5000) {
      return NextResponse.json({ error: "修正说明最多 5000 字" }, { status: 400 });
    }
    const db = getSupabaseAdmin();
    const { error } = await db.from("prediction_corrections").insert({ prediction_id, note });
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "追加修正失败" }, { status: 502 });
  }
}
