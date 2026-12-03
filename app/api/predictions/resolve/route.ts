import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import { getSessionUser } from "@/lib/auth";

// 判定一条观点：首次结算 / 改判 / 改回未决。原始预测内容不改写，只更新结果字段。
// 仅限 role=internal 的内部研究账号。
// - 首次结算（pending → correct/wrong）：记 resolved_at（结算时间）与 resolved_by
//   （判定人），写审计 action=resolve。
// - 改判（correct/wrong → 另一结果）或改回未决：必须填 reason，否则 400；写审计
//   action=correct/reopen，并自动追加一条修正记录写明改判原因与前后结果，
//   原判定留档可查（审计表 + 修正记录双份）。
// - 重复判为同一结果：400 拒绝，避免审计刷屏。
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
    const reason = String(b?.reason ?? "").trim();
    if (!id || id.length > 100 || !["correct", "wrong", "pending"].includes(outcome)) {
      return NextResponse.json({ error: "参数不正确" }, { status: 400 });
    }
    if (reason.length > 500) {
      return NextResponse.json({ error: "原因最多 500 字" }, { status: 400 });
    }
    const db = getSupabaseAdmin();
    const { data: old, error: readErr } = await db
      .from("predictions")
      .select("id, outcome")
      .eq("id", id)
      .maybeSingle();
    if (readErr) throw readErr;
    if (!old) return NextResponse.json({ error: "观点不存在" }, { status: 404 });
    const prev = old.outcome as string;
    if (prev === outcome) {
      return NextResponse.json({ error: "已是该判定结果，无需重复判定" }, { status: 400 });
    }
    const isFirst = prev === "pending";
    const isReopen = outcome === "pending";
    if (!isFirst && !reason) {
      return NextResponse.json({ error: "改判须填写原因" }, { status: 400 });
    }
    const action = isFirst ? "resolve" : isReopen ? "reopen" : "correct";
    const now = new Date().toISOString();
    const { error } = await db
      .from("predictions")
      .update({
        outcome,
        result: outcome,
        resolved_at: isReopen ? null : now,
        resolved_by: isReopen ? null : user.id,
      })
      .eq("id", id);
    if (error) throw error;
    const { error: auditErr } = await db.from("prediction_audit_log").insert({
      prediction_id: id,
      action,
      actor_member_id: user.id,
      old_outcome: prev,
      new_outcome: outcome,
      reason: reason || null,
    });
    if (auditErr) console.error("[predictions] audit insert failed", auditErr.message);
    if (!isFirst) {
      const label = (o: string) => (o === "correct" ? "正确" : o === "wrong" ? "错误" : "未决");
      const note = isReopen
        ? `改回未决：原判定为「${label(prev)}」，原因：${reason}`
        : `改判：由「${label(prev)}」改为「${label(outcome)}」，原因：${reason}`;
      const { error: corrErr } = await db.from("prediction_corrections").insert({ prediction_id: id, note });
      if (corrErr) console.error("[predictions] correction insert failed", corrErr.message);
    }
    return NextResponse.json({ ok: true, action });
  } catch {
    return NextResponse.json({ error: "判定观点失败" }, { status: 502 });
  }
}
