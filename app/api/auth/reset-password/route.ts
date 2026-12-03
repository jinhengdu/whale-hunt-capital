import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import { normalizeEmail, isValidEmail, hashSecret, deleteAllSessions } from "@/lib/auth";
import { verifyCode, consumeCode } from "@/lib/verify-code";

// 忘记密码：校验发送到注册邮箱的重置验证码后设置新密码，
// 并注销该账号的全部旧会话。
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const email = normalizeEmail(String(body?.email ?? ""));
  const code = String(body?.code ?? "").trim();
  const newPassword = String(body?.newPassword ?? "");
  if (!isValidEmail(email)) {
    return NextResponse.json({ error: "邮箱格式不正确" }, { status: 400 });
  }
  if (!/^\d{6}$/.test(code)) {
    return NextResponse.json({ error: "请输入 6 位验证码" }, { status: 400 });
  }
  if (newPassword.length < 8 || newPassword.length > 128) {
    return NextResponse.json({ error: "新密码为 8–128 位" }, { status: 400 });
  }
  try {
    const db = getSupabaseAdmin();
    const { data: member } = await db
      .from("members")
      .select("id")
      .eq("email", email)
      .maybeSingle();
    if (!member) {
      return NextResponse.json({ error: "该邮箱尚未注册" }, { status: 400 });
    }
    const checked = await verifyCode(email, "reset", code);
    if (!checked.ok) {
      return NextResponse.json({ error: checked.error }, { status: 400 });
    }
    const { error: updateError } = await db
      .from("members")
      .update({ password_hash: hashSecret(newPassword) })
      .eq("id", member.id);
    if (updateError) throw updateError;
    await consumeCode(email, "reset");
    await deleteAllSessions(member.id);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "服务暂不可用，请稍后再试" }, { status: 503 });
  }
}
