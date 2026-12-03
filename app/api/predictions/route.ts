import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import { getSessionUser } from "@/lib/auth";

// 观点验证 Track Record：原始预测一旦发布不可修改，只能追加修正记录。
// 发布观点与追加修正、判定结果仅限 role=internal 的内部研究账号
// （内部账号由站长在后台数据库配好，公开站不提供创建入口）。
// 0018：每条观点须写明结算规则；结算时记 resolved_at（结算时间）与 resolved_by
// （判定人）；每次发布 / 结算 / 改判 / 改回未决都写 prediction_audit_log。
const COLUMNS = "id, subject, judgment, horizon, target_range, invalidation, probability, result, outcome, settlement_rule, resolved_at, resolved_by, created_at";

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
    const [{ data: preds, error: e1 }, { data: corr, error: e2 }, { data: audit, error: e3 }] = await Promise.all([
      db.from("predictions").select(COLUMNS).order("created_at", { ascending: false }),
      db.from("prediction_corrections").select("id, prediction_id, note, created_at").order("created_at", { ascending: true }),
      db.from("prediction_audit_log").select("id, prediction_id, action, actor_member_id, old_outcome, new_outcome, reason, created_at").order("created_at", { ascending: false }),
    ]);
    if (e1 || e2 || e3) throw e1 || e2 || e3;
    // 判定人显示名：resolved_by 与审计 actor 都是 member id，查一次 members 换成用户名。
    const ids = new Set<string>();
    for (const p of preds ?? []) if (p.resolved_by) ids.add(p.resolved_by as string);
    for (const a of audit ?? []) if (a.actor_member_id) ids.add(a.actor_member_id as string);
    const resolvers: Record<string, string> = {};
    if (ids.size > 0) {
      const { data: members } = await db.from("members").select("id, username").in("id", [...ids]);
      for (const m of members ?? []) resolvers[m.id as string] = (m.username as string) ?? "";
    }
    return NextResponse.json({ items: preds ?? [], corrections: corr ?? [], audit: audit ?? [], resolvers });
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
    const settlement_rule = String(b?.settlement_rule ?? "").trim();
    if (horizon.length > 200 || target_range.length > 200 || invalidation.length > 500) {
      return NextResponse.json({ error: "字段过长" }, { status: 400 });
    }
    if (settlement_rule.length > 500) {
      return NextResponse.json({ error: "结算规则最多 500 字" }, { status: 400 });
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
        settlement_rule,
        result: "pending",
      })
      .select("id")
      .single();
    if (error) throw error;
    const { error: auditErr } = await db.from("prediction_audit_log").insert({
      prediction_id: data.id,
      action: "create",
      actor_member_id: gate.user.id,
      old_outcome: null,
      new_outcome: "pending",
      reason: null,
    });
    if (auditErr) console.error("[predictions] audit create failed", auditErr.message);
    return NextResponse.json({ ok: true, id: data.id });
  } catch {
    return NextResponse.json({ error: "发布观点失败" }, { status: 502 });
  }
}
