import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import {
  normalizeEmail,
  isValidEmail,
  hashSecret,
  createSession,
  sessionCookieOptions,
  SESSION_COOKIE,
} from "@/lib/auth";
import { verifyCode, consumeCode } from "@/lib/verify-code";

// 邮箱注册：验证码校验通过后创建 role=user 的普通账号并直接登录。
// 一个邮箱只能注册一个账号：提交时服务端再查一次，重复注册直接拒绝。
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const email = normalizeEmail(String(body?.email ?? ""));
  const code = String(body?.code ?? "").trim();
  const username = String(body?.username ?? "").trim();
  const password = String(body?.password ?? "");
  if (!isValidEmail(email)) {
    return NextResponse.json({ error: "邮箱格式不正确" }, { status: 400 });
  }
  if (!/^\S{2,20}$/.test(username)) {
    return NextResponse.json({ error: "用户名为 2–20 个字符，不能含空格" }, { status: 400 });
  }
  if (password.length < 8 || password.length > 128) {
    return NextResponse.json({ error: "登录密码为 8–128 位" }, { status: 400 });
  }
  if (!/^\d{6}$/.test(code)) {
    return NextResponse.json({ error: "请输入 6 位验证码" }, { status: 400 });
  }
  try {
    const db = getSupabaseAdmin();
    const { data: existing } = await db
      .from("members")
      .select("id")
      .eq("email", email)
      .maybeSingle();
    if (existing) {
      return NextResponse.json({ error: "该邮箱已注册，请直接登录" }, { status: 400 });
    }
    const { data: nameTaken } = await db
      .from("members")
      .select("id")
      .eq("username", username)
      .maybeSingle();
    if (nameTaken) {
      return NextResponse.json({ error: "该用户名已被使用" }, { status: 400 });
    }
    const checked = await verifyCode(email, "register", code);
    if (!checked.ok) {
      return NextResponse.json({ error: checked.error }, { status: 400 });
    }
    const { data: member, error: insertError } = await db
      .from("members")
      .insert({ email, username, password_hash: hashSecret(password), role: "user" })
      .select("id, email, username, role")
      .single();
    if (insertError || !member) {
      // 并发重复注册会被唯一约束拦下
      if (insertError?.code === "23505") {
        return NextResponse.json({ error: "该邮箱已注册，请直接登录" }, { status: 400 });
      }
      throw insertError ?? new Error("注册失败");
    }
    await consumeCode(email, "register");
    const token = await createSession(member.id);
    const res = NextResponse.json({
      ok: true,
      user: { email: member.email, username: member.username, role: member.role },
    });
    res.cookies.set(SESSION_COOKIE, token, sessionCookieOptions());
    return res;
  } catch {
    return NextResponse.json({ error: "服务暂不可用，请稍后再试" }, { status: 503 });
  }
}
