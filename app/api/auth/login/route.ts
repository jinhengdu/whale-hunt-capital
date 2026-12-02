import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import {
  normalizeEmail,
  verifySecret,
  createSession,
  sessionCookieOptions,
  SESSION_COOKIE,
} from "@/lib/auth";

// 账号登录：account 可填注册邮箱或用户名，配合密码登录。
// 只有完成邮箱验证注册的账号才能登录：用未注册的邮箱登录会明确提示
// 「该邮箱尚未注册，请先注册」，绝不静默注册或放行；密码错误同样拒绝。
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const account = String(body?.account ?? "").trim();
  const password = String(body?.password ?? "");
  if (!account || !password) {
    return NextResponse.json({ error: "请输入账号和密码" }, { status: 400 });
  }
  try {
    const db = getSupabaseAdmin();
    const isEmail = account.includes("@");
    const query = db.from("members").select("id, email, username, role, password_hash");
    const { data: member } = isEmail
      ? await query.eq("email", normalizeEmail(account)).maybeSingle()
      : await query.eq("username", account).maybeSingle();
    if (!member) {
      if (isEmail) {
        return NextResponse.json({ error: "该邮箱尚未注册，请先注册" }, { status: 400 });
      }
      return NextResponse.json({ error: "账号或密码不正确" }, { status: 400 });
    }
    if (!verifySecret(password, member.password_hash)) {
      return NextResponse.json({ error: "账号或密码不正确" }, { status: 400 });
    }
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
