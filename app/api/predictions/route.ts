import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import { getSessionUser } from "@/lib/auth";

// 观点验证 Track Record：原始预测一旦发布不可修改，只能追加修正记录。
// 发布观点与追加修正、判定结果仅限 role=internal 的内部研究账号
// （内部账号由站长在后台数据库配好，公开站不提供创建入口）。
const COLUMNS = "id, subject, judgment, horizon, target_range, invalidation, probability, result, outcome, created_at";

async function requireInternal() {
  const user = await getSessionUser();
  if (!user) return { error: NextResponse.json({ error: "请先登录" }, { status: 401 }) };
  if (user.role !== "internal") {
    return { error: NextResponse.json({ error: "仅内部研究账号可发布观点" }, { status: 403 }) };
  }
  return { user };
}

export async function GET() {
  try {
    const db = getSupabaseAdmin();
    const [{ data: preds, error: e1 }, { data: corr, error: e2 }] = await Promise.all([
      db.from("predictions").select(COLUMNS).order("created_at", { ascending: false }),
      db.from("prediction_corrections").select("id, prediction_id, note, created_at").order("created_at", { ascending: true }),
    ]);
    if (e1 || e2) throw e1 || e2;
    return NextResponse.json({ items: preds ?? [], corrections: corr ?? [] });
  } catch {
    return NextResponse.json({ error: "读取观点失败" }, { status: 502 });
  }
}

export async function POST(req: Request) {
  try {
    const gate = await requireInternal();
    if ("error" in gate) return gate.error;
    const b = await req.json().catch(() => ({}));
    const subject = String(b?.subject ?? "").trim();
    const judgment = String(b?.judgment ?? "").trim();
    if (!subject || !judgment) return NextResponse.json({ error: "主题与判断必填" }, { status: 400 });
    if (subject.length > 200) {
      return NextResponse.json({ error: "主题最多 200 字" }, { status: 400 });
    }
    if (judgment.length > 2000) {
      return NextResponse.json({ error: "判断最多 2000 字" }, { status: 400 });
    }
    const horizon = String(b?.horizon ?? "");
    const target_range = String(b?.target_range ?? "");
    const invalidation = String(b?.invalidation ?? "");
    if (horizon.length > 200 || target_range.length > 200 || invalidation.length > 500) {
      return NextResponse.json({ error: "字段过长" }, { status: 400 });
    }
    const probability = Number(b?.probability);
    if (!Number.isFinite(probability) || probability < 0 || probability > 100) {
      return NextResponse.json({ error: "概率须在 0–100 之间" }, { status: 400 });
    }
    const db = getSupabaseAdmin();
    const { data, error } = await db
      .from("predictions")
      .insert({
        subject,
        judgment,
        horizon,
        target_range,
        invalidation,
        probability,
        result: "pending",
      })
      .select("id")
      .single();
    if (error) throw error;
    return NextResponse.json({ ok: true, id: data.id });
  } catch {
    return NextResponse.json({ error: "发布观点失败" }, { status: 502 });
  }
}
