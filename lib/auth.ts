import crypto from "node:crypto";
import { cookies } from "next/headers";
import { getSupabaseAdmin } from "./supabase";

export const SESSION_COOKIE = "whc_session";
export const SESSION_DAYS = 30;

// ---------- 邮箱 ----------

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export function isValidEmail(email: string): boolean {
  return EMAIL_RE.test(email);
}

// ---------- PBKDF2 加盐哈希（密码与验证码都只存这种哈希，绝不明文） ----------
// 格式：pbkdf2$<iterations>$<saltHex>$<hashHex>

export function hashSecret(secret: string): string {
  const salt = crypto.randomBytes(16);
  const hash = crypto.pbkdf2Sync(secret, salt, 100000, 64, "sha512");
  return `pbkdf2$100000$${salt.toString("hex")}$${hash.toString("hex")}`;
}

export function verifySecret(secret: string, stored: string): boolean {
  try {
    const parts = stored.split("$");
    if (parts.length !== 4 || parts[0] !== "pbkdf2") return false;
    const iterations = parseInt(parts[1], 10);
    const salt = Buffer.from(parts[2], "hex");
    const expected = Buffer.from(parts[3], "hex");
    if (!iterations || salt.length === 0 || expected.length === 0) return false;
    const hash = crypto.pbkdf2Sync(secret, salt, iterations, expected.length, "sha512");
    return crypto.timingSafeEqual(hash, expected);
  } catch {
    return false;
  }
}

// ---------- 验证码与会话 ----------

export function randomCode(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}

function randomToken(): string {
  return crypto.randomBytes(32).toString("hex");
}

function sha256(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

export type SessionUser = {
  id: string;
  email: string;
  username: string;
  role: string;
};

export async function createSession(memberId: string): Promise<string> {
  const token = randomToken();
  const db = getSupabaseAdmin();
  const expires = new Date(Date.now() + SESSION_DAYS * 86400 * 1000);
  const { error } = await db.from("sessions").insert({
    member_id: memberId,
    token_hash: sha256(token),
    expires_at: expires.toISOString(),
  });
  if (error) throw new Error("创建会话失败");
  return token;
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const db = getSupabaseAdmin();
  const { data: session } = await db
    .from("sessions")
    .select("member_id, expires_at")
    .eq("token_hash", sha256(token))
    .maybeSingle();
  if (!session || new Date(session.expires_at).getTime() < Date.now()) return null;
  const { data: member } = await db
    .from("members")
    .select("id, email, username, role")
    .eq("id", session.member_id)
    .maybeSingle();
  if (!member) return null;
  return member as SessionUser;
}

export async function deleteSessionByToken(token: string): Promise<void> {
  const db = getSupabaseAdmin();
  await db.from("sessions").delete().eq("token_hash", sha256(token));
}

export async function deleteAllSessions(memberId: string): Promise<void> {
  const db = getSupabaseAdmin();
  await db.from("sessions").delete().eq("member_id", memberId);
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_DAYS * 86400,
  };
}
