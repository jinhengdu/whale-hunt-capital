import { getSupabaseAdmin } from "./supabase";
import { hashSecret, verifySecret } from "./auth";

// 本站自研图形验证码（注册防机器人批量注册）：不接任何第三方验证码服务，
// 无需 reCAPTCHA / Turnstile / hCaptcha，也不用另外注册 Key。
// 答案只存 PBKDF2 加盐哈希（复用 lib/auth 的 hashSecret），绝不明文。
// 挑战 5 分钟有效、错 5 次作废、用过一次即作废。

export const CAPTCHA_TTL_MS = 5 * 60 * 1000;
const MAX_ATTEMPTS = 5;

// 排除易混淆字符：0/O、1/l/I 都不要
const CAPTCHA_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export function randomCaptchaText(length = 5): string {
  let out = "";
  for (let i = 0; i < length; i++) {
    out += CAPTCHA_CHARS[Math.floor(Math.random() * CAPTCHA_CHARS.length)];
  }
  return out;
}

// 深海黑底 + 金色字：贴合本站深海黑 + 金色风格
const GOLD_SHADES = ["#d4af37", "#e5c15d", "#c9a227", "#f0d060", "#b8912a"];
const LINE_COLORS = ["#2a4a6b", "#d4af37", "#3a5a7a", "#7a6a2a"];
const DOT_COLORS = ["#d4af37", "#e5c15d", "#3a5a7a", "#c9a227"];

export function generateCaptchaSvg(code: string): string {
  const W = 150;
  const H = 50;
  const rand = (min: number, max: number) => min + Math.random() * (max - min);
  const pick = (arr: string[]) => arr[Math.floor(Math.random() * arr.length)];

  // 字符：随机旋转 / 上下错位 / 大小与金色深浅各不相同
  let chars = "";
  for (let i = 0; i < code.length; i++) {
    const x = 14 + i * 25 + rand(-3, 3);
    const y = 33 + rand(-5, 5);
    const rotate = rand(-25, 25);
    const size = Math.round(rand(25, 31));
    chars +=
      `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" ` +
      `font-family="Arial, Helvetica, sans-serif" font-size="${size}" font-weight="bold" ` +
      `fill="${pick(GOLD_SHADES)}" ` +
      `transform="rotate(${rotate.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)})">${code[i]}</text>`;
  }

  // 干扰线
  let lines = "";
  for (let i = 0; i < 4; i++) {
    lines +=
      `<line x1="${rand(0, W).toFixed(1)}" y1="${rand(0, H).toFixed(1)}" ` +
      `x2="${rand(0, W).toFixed(1)}" y2="${rand(0, H).toFixed(1)}" ` +
      `stroke="${pick(LINE_COLORS)}" stroke-width="1" opacity="0.55"/>`;
  }

  // 噪点
  let dots = "";
  for (let i = 0; i < 28; i++) {
    dots +=
      `<circle cx="${rand(0, W).toFixed(1)}" cy="${rand(0, H).toFixed(1)}" ` +
      `r="${rand(0.6, 1.6).toFixed(1)}" fill="${pick(DOT_COLORS)}" opacity="0.5"/>`;
  }

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">` +
    `<rect width="${W}" height="${H}" fill="#0b1220"/>` +
    lines +
    dots +
    chars +
    `</svg>`
  );
}

// 创建一条验证码挑战：返回挑战 id 与 SVG 图；答案只存哈希。
export async function createCaptchaChallenge(): Promise<{ id: string; svg: string }> {
  const db = getSupabaseAdmin();
  const text = randomCaptchaText(5);
  const svg = generateCaptchaSvg(text);
  const { data, error } = await db
    .from("captcha_challenges")
    .insert({
      code_hash: hashSecret(text.toUpperCase()),
      expires_at: new Date(Date.now() + CAPTCHA_TTL_MS).toISOString(),
      attempts: 0,
      used: false,
    })
    .select("id")
    .single();
  if (error || !data) throw new Error("验证码创建失败");
  return { id: data.id, svg };
}

// 校验验证码挑战（答案不区分大小写）：
// 无记录 / 已用过 / 过期 → 已失效，请重新获取；错 5 次 → 作废；
// 答对 → 标记已用（一次有效），返回 ok。
export async function verifyCaptchaChallenge(
  id: string,
  answer: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const db = getSupabaseAdmin();
  const { data: row } = await db
    .from("captcha_challenges")
    .select("id, code_hash, expires_at, attempts, used")
    .eq("id", id)
    .maybeSingle();
  if (!row) return { ok: false, error: "验证码已失效，请重新获取" };
  if (row.used) {
    await db.from("captcha_challenges").delete().eq("id", row.id);
    return { ok: false, error: "验证码已失效，请重新获取" };
  }
  if (new Date(row.expires_at).getTime() < Date.now()) {
    await db.from("captcha_challenges").delete().eq("id", row.id);
    return { ok: false, error: "验证码已失效，请重新获取" };
  }
  if (row.attempts >= MAX_ATTEMPTS) {
    await db.from("captcha_challenges").delete().eq("id", row.id);
    return { ok: false, error: "验证码错误次数过多，请重新获取" };
  }
  if (!verifySecret(answer.trim().toUpperCase(), row.code_hash)) {
    const attempts = row.attempts + 1;
    if (attempts >= MAX_ATTEMPTS) {
      await db.from("captcha_challenges").delete().eq("id", row.id);
      return { ok: false, error: "验证码错误次数过多，请重新获取" };
    }
    await db.from("captcha_challenges").update({ attempts }).eq("id", row.id);
    return { ok: false, error: "验证码错误，请重新获取" };
  }
  await db.from("captcha_challenges").update({ used: true }).eq("id", row.id);
  return { ok: true };
}
