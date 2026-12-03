import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { deleteSessionByToken, sessionCookieOptions, SESSION_COOKIE } from "@/lib/auth";

// 退出登录：销毁当前会话 token 并清除 Cookie。
export async function POST() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    try {
      await deleteSessionByToken(token);
    } catch {
      // 会话已不存在也视为退出成功
    }
  }
  const res = NextResponse.json({ ok: true });
  // 清除 Cookie 时用与设置时相同的属性（httpOnly / sameSite / secure / path），
  // 否则浏览器可能因属性不一致而不清除旧 Cookie。
  res.cookies.set(SESSION_COOKIE, "", { ...sessionCookieOptions(), maxAge: 0 });
  return res;
}
