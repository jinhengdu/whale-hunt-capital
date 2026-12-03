// 登录与高频接口限流：持久化计数存在 Supabase 表 auth_rate_limits 中
// （Vercel serverless 多实例共享，重启不丢失）。
// 关键设计：表还没建好（迁移未执行）或数据库出错时全部 fail-open——
// 限流直接放行，登录与注册流程绝不因此中断；限流只是暂时不生效。
// 迁移文件见 supabase/migrations/0013_auth_rate_limits.sql，
// 需在 Supabase SQL Editor 执行一次，执行后限流自动生效。
import { getSupabaseAdmin } from "./supabase";

export function getClientIp(req: Request): string {
  const xff = req.headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0]?.trim() || "unknown";
  return req.headers.get("x-real-ip")?.trim() || "unknown";
}

type RateRow = {
  key: string;
  attempts: number;
  locked_until: string | null;
  updated_at: string;
};

async function getRow(key: string): Promise<RateRow | null> {
  const db = getSupabaseAdmin();
  const { data } = await db
    .from("auth_rate_limits")
    .select("key, attempts, locked_until, updated_at")
    .eq("key", key)
    .maybeSingle();
  return (data as RateRow | null) ?? null;
}

// 返回剩余锁定秒数；0 表示未锁定。出错时返回 0（放行）。
export async function getLockRemainingSec(key: string): Promise<number> {
  try {
    const row = await getRow(key);
    if (!row?.locked_until) return 0;
    const remain = Math.ceil((new Date(row.locked_until).getTime() - Date.now()) / 1000);
    return remain > 0 ? remain : 0;
  } catch {
    return 0;
  }
}

// 记录一次失败：次数达到 maxAttempts 后锁定 lockMs 毫秒，并把计数清零
// （锁过期后从头开始计）。出错时静默放行。
export async function recordRateFailure(
  key: string,
  maxAttempts: number,
  lockMs: number,
): Promise<void> {
  try {
    const db = getSupabaseAdmin();
    const row = await getRow(key);
    const attempts = (row?.attempts ?? 0) + 1;
    const now = new Date().toISOString();
    if (attempts >= maxAttempts) {
      await db.from("auth_rate_limits").upsert({
        key,
        attempts: 0,
        locked_until: new Date(Date.now() + lockMs).toISOString(),
        updated_at: now,
      });
    } else {
      await db.from("auth_rate_limits").upsert({
        key,
        attempts,
        locked_until: null,
        updated_at: now,
      });
    }
  } catch {
    // fail-open：限流表不可用时不影响登录
  }
}

// 登录成功后清除该键的失败计数。出错时静默放行。
export async function clearRateLimit(key: string): Promise<void> {
  try {
    const db = getSupabaseAdmin();
    await db.from("auth_rate_limits").delete().eq("key", key);
  } catch {
    // fail-open
  }
}

// 窗口计数限流（用于邮箱查重、验证码请求等高频接口）：
// windowMs 内超过 max 次则锁定到窗口结束。返回剩余锁定秒数，0 表示放行。
export async function consumeWindowLimit(
  key: string,
  max: number,
  windowMs: number,
): Promise<number> {
  try {
    const db = getSupabaseAdmin();
    const now = Date.now();
    const row = await getRow(key);
    if (row?.locked_until) {
      const remain = Math.ceil((new Date(row.locked_until).getTime() - now) / 1000);
      if (remain > 0) return remain;
    }
    if (!row || now - new Date(row.updated_at).getTime() > windowMs) {
      await db.from("auth_rate_limits").upsert({
        key,
        attempts: 1,
        locked_until: null,
        updated_at: new Date(now).toISOString(),
      });
      return 0;
    }
    const attempts = row.attempts + 1;
    if (attempts > max) {
      const lockedUntil = new Date(new Date(row.updated_at).getTime() + windowMs);
      await db.from("auth_rate_limits").upsert({
        key,
        attempts,
        locked_until: lockedUntil.toISOString(),
        updated_at: row.updated_at,
      });
      return Math.max(1, Math.ceil((lockedUntil.getTime() - now) / 1000));
    }
    await db.from("auth_rate_limits").upsert({
      key,
      attempts,
      locked_until: null,
      updated_at: row.updated_at,
    });
    return 0;
  } catch {
    return 0;
  }
}
