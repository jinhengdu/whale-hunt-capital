import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import {
  normalizeEmail,
  verifySecret,
  hashSecret,
  createSession,
  sessionCookieOptions,
  SESSION_COOKIE,
} from "@/lib/auth";
import {
  getClientIp,
  getLockRemainingSec,
  recordRateFailure,
  clearRateLimit,
} from "@/lib/rate-limit";

// 账号登录：account 可填注册邮箱或用户名，配合密码登录。
// 只有完成邮箱验证注册的账号才能登录：用未注册的邮箱登录会明确提示
// 「该邮箱尚未注册，请先注册」，绝不静默注册或放行；密码错误同样拒绝。
//
// 防暴力破解：同一账号连续失败 10 次、或同一 IP 连续失败 5 次后锁定 15 分钟
// （持久化计数在 Supabase 表 auth_rate_limits 中；迁移未执行时限流自动放行，
// 登录不受影响）。账号不存在时也跑一次假校验，避免用响应时间判断账号是否存在。
const ACCT_MAX_FAILURES = 10;
const IP_MAX_FAILURES = 5;
const LOCK_MS = 15 * 60 * 1000;

// 计时均衡用的假哈希（不是密钥，只是一串合法格式的 PBKDF2 哈希，
// 让“账号不存在”也付出与“密码错误”相同的哈希计算时间）。
const DUMMY_HASH = hashSecret("whc-login-timing-dummy");

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const account = String(body?.account ?? "").trim();
  const password = String(body?.password ?? "");
  if (!account || !password) {
    return NextResponse.json({ error: "请输入账号和密码" }, { status: 400 });
  }
  if (account.length > 254 || password.length > 128) {
    return NextResponse.json({ error: "账号或密码不正确" }, { status: 400 });
  }
  const isEmail = account.includes("@");
  const acctKey = isEmail
    ? `login:acct:${normalizeEmail(account)}`
    : `login:acct:u:${account.toLowerCase()}`;
  const ipKey = `login:ip:${getClientIp(req)}`;
  const [acctLocked, ipLocked] = await Promise.all([
    getLockRemainingSec(acctKey),
    getLockRemainingSec(ipKey),
  ]);
  if (acctLocked > 0 || ipLocked > 0) {
    return NextResponse.json({ error: "登录尝试过多，请 15 分钟后再试" }, { status: 429 });
  }
  try {
    const db = getSupabaseAdmin();
    const query = db.from("members").select("id, email, username, role, password_hash");
    const { data: member } = isEmail
      ? await query.eq("email", normalizeEmail(account)).maybeSingle()
      : await query.eq("username", account).maybeSingle();
    if (!member) {
      // 账号不存在：跑一次假校验均衡时间，再记一次失败（防枚举与暴力破解）。
      verifySecret(password, DUMMY_HASH);
      await Promise.all([
        recordRateFailure(acctKey, ACCT_MAX_FAILURES, LOCK_MS),
        recordRateFailure(ipKey, IP_MAX_FAILURES, LOCK_MS),
      ]);
      if (isEmail) {
        return NextResponse.json({ error: "该邮箱尚未注册，请先注册" }, { status: 400 });
      }
      return NextResponse.json({ error: "账号或密码不正确" }, { status: 400 });
    }
    if (!verifySecret(password, member.password_hash)) {
      await Promise.all([
        recordRateFailure(acctKey, ACCT_MAX_FAILURES, LOCK_MS),
        recordRateFailure(ipKey, IP_MAX_FAILURES, LOCK_MS),
      ]);
      return NextResponse.json({ error: "账号或密码不正确" }, { status: 400 });
    }
    await Promise.all([clearRateLimit(acctKey), clearRateLimit(ipKey)]);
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
