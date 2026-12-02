import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import { normalizeEmail, isValidEmail } from "@/lib/auth";

// 注册页邮箱查重：registered=true 表示该邮箱已存在账号，必须直接登录，不能重复注册。
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const email = normalizeEmail(String(body?.email ?? ""));
  if (!isValidEmail(email)) {
    return NextResponse.json({ registered: false, error: "邮箱格式不正确" }, { status: 400 });
  }
  try {
    const db = getSupabaseAdmin();
    const { data, error } = await db
      .from("members")
      .select("id")
      .eq("email", email)
      .maybeSingle();
    if (error) throw error;
    return NextResponse.json({ registered: !!data });
  } catch {
    return NextResponse.json({ registered: false, error: "服务暂不可用，请稍后再试" }, { status: 503 });
  }
}
