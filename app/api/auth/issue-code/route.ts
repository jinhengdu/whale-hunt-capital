import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import { normalizeEmail, isValidEmail } from "@/lib/auth";

export const dynamic = "force-dynamic";

// 验证码入库接口：供站长的 Muse 发码定时任务调用。任务生成 6 位验证码并从
// 站长 Gmail 发出后，把验证码的 PBKDF2 哈希传给本接口存入 email_codes，
// 网站验码逻辑（lib/verify-code.ts）不变。
// 鉴权：请求头 x-code-issue-secret 必须等于环境变量 CODE_ISSUE_SECRET。
// 未配置 CODE_ISSUE_SECRET 时一律返回 503。
// 注意：CODE_ISSUE_SECRET 只放在 Vercel 环境变量里，绝不写进代码或提交到 Git。

const CODE_HASH_RE = /^pbkdf2\$\d+\$[0-9a-f]+\$[0-9a-f]+$/;
const CODE_TTL_MS = 10 * 60 * 1000; // 验证码 10 分钟有效

function checkSecret(req: Request): "ok" | "unconfigured" | "forbidden" {
  const expected = process.env.CODE_ISSUE_SECRET;
  if (!expected) return "unconfigured";
  const got = Buffer.from(req.headers.get("x-code-issue-secret") ?? "");
  const want = Buffer.from(expected);
  if (got.length !== want.length) return "forbidden";
  return crypto.timingSafeEqual(got, want) ? "ok" : "forbidden";
}

function authError(auth: "unconfigured" | "forbidden") {
  if (auth === "unconfigured") {
    return NextResponse.json({ error: "发码接口未配置" }, { status: 503 });
  }
  return NextResponse.json({ error: "无权访问" }, { status: 403 });
}

// POST：{ requestId, email, purpose: "register" | "reset", codeHash }
// 校验：邮箱格式正确、purpose 合法、codeHash 符合 PBKDF2 哈希格式、
// requestId 存在且状态为 pending 且邮箱+用途与该请求一致，否则 400/404。
// 成功后：往 email_codes 插一条（10 分钟有效、attempts 0）；把该请求标为 sent；
// 把同一邮箱+用途的其他 pending 请求标为 superseded。
export async function POST(req: Request) {
  const auth = checkSecret(req);
  if (auth !== "ok") return authError(auth);
  try {
    const body = await req.json().catch(() => ({}));
    const requestId = String(body?.requestId ?? "");
    const email = normalizeEmail(String(body?.email ?? ""));
    const purpose = body?.purpose;
    const codeHash = String(body?.codeHash ?? "");
    if (
      !requestId ||
      !isValidEmail(email) ||
      (purpose !== "register" && purpose !== "reset") ||
      !CODE_HASH_RE.test(codeHash)
    ) {
      return NextResponse.json({ error: "参数不正确" }, { status: 400 });
    }
    const db = getSupabaseAdmin();
    const { data: row, error: rowError } = await db
      .from("code_requests")
      .select("id, email, purpose, status")
      .eq("id", requestId)
      .maybeSingle();
    if (rowError) throw rowError;
    if (!row) {
      return NextResponse.json({ error: "该请求不存在" }, { status: 404 });
    }
    if (row.status !== "pending" || row.email !== email || row.purpose !== purpose) {
      return NextResponse.json({ error: "该请求不存在或已被处理" }, { status: 404 });
    }
    const { error: insertError } = await db.from("email_codes").insert({
      email,
      purpose,
      code_hash: codeHash,
      expires_at: new Date(Date.now() + CODE_TTL_MS).toISOString(),
      attempts: 0,
    });
    if (insertError) throw insertError;
    const now = new Date().toISOString();
    await db
      .from("code_requests")
      .update({ status: "sent", processed_at: now })
      .eq("id", requestId)
      .eq("status", "pending");
    // 同一邮箱+用途的其他 pending 请求作废
    await db
      .from("code_requests")
      .update({ status: "superseded", processed_at: now })
      .eq("email", email)
      .eq("purpose", purpose)
      .eq("status", "pending")
      .neq("id", requestId);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "验证码入库失败，请稍后再试" }, { status: 502 });
  }
}
