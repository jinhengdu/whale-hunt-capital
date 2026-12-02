import { getSupabaseAdmin } from "./supabase";
import { verifySecret } from "./auth";

// 校验验证码（注册与重置密码共用）：
// 无记录 → 请先获取验证码；过期 → 删除并提示过期；
// 错 5 次 → 作废并提示重新获取；正确 → 返回 ok。
export async function verifyCode(
  email: string,
  purpose: "register" | "reset",
  code: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const db = getSupabaseAdmin();
  const { data: row } = await db
    .from("email_codes")
    .select("id, code_hash, expires_at, attempts")
    .eq("email", email)
    .eq("purpose", purpose)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!row) return { ok: false, error: "请先获取验证码" };
  if (new Date(row.expires_at).getTime() < Date.now()) {
    await db.from("email_codes").delete().eq("id", row.id);
    return { ok: false, error: "验证码已过期，请重新获取" };
  }
  if (row.attempts >= 5) {
    await db.from("email_codes").delete().eq("id", row.id);
    return { ok: false, error: "验证码错误次数过多，请重新获取" };
  }
  if (!verifySecret(code, row.code_hash)) {
    const attempts = row.attempts + 1;
    if (attempts >= 5) {
      await db.from("email_codes").delete().eq("id", row.id);
      return { ok: false, error: "验证码错误次数过多，请重新获取" };
    }
    await db.from("email_codes").update({ attempts }).eq("id", row.id);
    return { ok: false, error: "验证码不正确" };
  }
  return { ok: true };
}

export async function consumeCode(email: string, purpose: "register" | "reset"): Promise<void> {
  const db = getSupabaseAdmin();
  await db.from("email_codes").delete().eq("email", email).eq("purpose", purpose);
}
