import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import { normalizeEmail, isValidEmail, hashSecret, randomCode } from "@/lib/auth";
import { verifyCaptchaChallenge } from "@/lib/captcha";
import { sendVerificationCode } from "@/lib/mail";

const CODE_TTL_MS = 10 * 60 * 1000; // 验证码 10 分钟有效
const RESEND_INTERVAL_MS = 60 * 1000; // 同一邮箱 60 秒限发一次

// 请求验证码：注册或重置密码。注册用途下先过图形验证码（防机器人批量注册），
// 再查已注册邮箱（已注册直接拒绝，不发码）；重置用途下未注册邮箱直接拒绝。
// 图形验证码不通过一律 400；重置用途不要求图形验证码。验证码只存 PBKDF2 哈希。
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const email = normalizeEmail(String(body?.email ?? ""));
  const purpose = body?.purpose === "reset" ? "reset" : "register";
  if (!isValidEmail(email)) {
    return NextResponse.json({ error: "邮箱格式不正确" }, { status: 400 });
  }
  try {
    const db = getSupabaseAdmin();

    // 注册：先校验图形验证码，通过后才继续查库、限频、发邮件验证码
    if (purpose === "register") {
      const captchaId = String(body?.captchaId ?? "");
      const captchaAnswer = String(body?.captchaAnswer ?? "");
      if (!captchaId || !captchaAnswer.trim()) {
        return NextResponse.json({ error: "请先完成图形验证码" }, { status: 400 });
      }
      const captcha = await verifyCaptchaChallenge(captchaId, captchaAnswer);
      if (!captcha.ok) {
        return NextResponse.json({ error: captcha.error }, { status: 400 });
      }
    }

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

    // 60 秒限频
    const { data: latest } = await db
      .from("email_codes")
      .select("created_at")
      .eq("email", email)
      .eq("purpose", purpose)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (latest && Date.now() - new Date(latest.created_at).getTime() < RESEND_INTERVAL_MS) {
      return NextResponse.json({ error: "请求过于频繁，请 60 秒后再试" }, { status: 429 });
    }

    const code = randomCode();
    const { data: inserted, error: insertError } = await db
      .from("email_codes")
      .insert({
        email,
        purpose,
        code_hash: hashSecret(code),
        expires_at: new Date(Date.now() + CODE_TTL_MS).toISOString(),
        attempts: 0,
      })
      .select("id")
      .single();
    if (insertError || !inserted) throw insertError ?? new Error("验证码保存失败");

    try {
      await sendVerificationCode(email, code, purpose);
    } catch (mailError) {
      // 发信失败：删掉刚建的验证码行，方便用户立即重试
      await db.from("email_codes").delete().eq("id", inserted.id);
      throw mailError;
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    if (msg.includes("Supabase 未配置")) {
      return NextResponse.json({ error: "服务未配置，请联系站长" }, { status: 503 });
    }
    if (msg.includes("邮件服务未配置")) {
      return NextResponse.json({ error: "邮件服务未配置，请联系站长" }, { status: 503 });
    }
    return NextResponse.json({ error: "验证码发送失败，请稍后再试" }, { status: 502 });
  }
}
