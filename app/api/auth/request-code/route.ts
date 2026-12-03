import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import { normalizeEmail, isValidEmail } from "@/lib/auth";
import { getClientIp, consumeWindowLimit } from "@/lib/rate-limit";

const RESEND_INTERVAL_MS = 60 * 1000; // 同一邮箱 60 秒限发一次
const IP_HOURLY_MAX = 20; // 同一 IP 每小时最多请求 20 次验证码（防批量刷队列）

// 请求验证码：注册或重置密码。先查已注册邮箱（注册用途下已注册直接拒绝，不发码；
// 重置用途下未注册邮箱直接拒绝）。网站不再自己经 SMTP 发验证码：只把请求排进
// code_requests 队列，由站长的 Muse 定时任务每分钟取队、生成 6 位验证码并从
// 站长 Gmail 发出，再把验证码哈希经内部接口存入 email_codes；网站验码、建账号
// 的逻辑不变（见 lib/verify-code.ts）。
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const email = normalizeEmail(String(body?.email ?? ""));
  const purpose = body?.purpose === "reset" ? "reset" : "register";
  if (!isValidEmail(email)) {
    return NextResponse.json({ error: "邮箱格式不正确" }, { status: 400 });
  }
  // 同一 IP 每小时限流（在 60 秒/邮箱限频之外，防用大量邮箱刷队列）。
  const ipLockedSec = await consumeWindowLimit(
    `request-code:ip:${getClientIp(req)}`,
    IP_HOURLY_MAX,
    60 * 60 * 1000,
  );
  if (ipLockedSec > 0) {
    return NextResponse.json({ error: "请求过于频繁，请稍后再试" }, { status: 429 });
  }
  try {
    const db = getSupabaseAdmin();

    const { data: member } = await db
      .from("members")
      .select("id")
      .eq("email", email)
      .maybeSingle();
    if (purpose === "register" && member) {
      return NextResponse.json({ error: "该邮箱已注册，请直接登录" }, { status: 400 });
    }
    if (purpose === "reset" && !member) {
      return NextResponse.json({ error: "该邮箱尚未注册" }, { status: 400 });
    }

    // 60 秒限频：查该邮箱+用途最新一条排队请求
    const { data: latest } = await db
      .from("code_requests")
      .select("created_at")
      .eq("email", email)
      .eq("purpose", purpose)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (latest && Date.now() - new Date(latest.created_at).getTime() < RESEND_INTERVAL_MS) {
      return NextResponse.json({ error: "请求过于频繁，请 60 秒后再试" }, { status: 429 });
    }

    const { error: insertError } = await db.from("code_requests").insert({
      email,
      purpose,
      status: "pending",
    });
    if (insertError) throw insertError;
    return NextResponse.json({ ok: true, queued: true });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    if (msg.includes("Supabase 未配置")) {
      return NextResponse.json({ error: "服务未配置，请联系站长" }, { status: 503 });
    }
    return NextResponse.json({ error: "验证码发送失败，请稍后再试" }, { status: 502 });
  }
}
