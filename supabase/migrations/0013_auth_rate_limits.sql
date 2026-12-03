-- 0013：登录与高频接口限流表。
-- 用途：登录暴力破解防护（同一账号 / 同一 IP 连续失败多次后锁定），
-- 以及邮箱查重、验证码请求等高频接口的窗口计数。
-- 限流代码见 lib/rate-limit.ts。
--
-- 执行方式：在 Supabase SQL Editor 执行本文件一次。
-- 注意：本迁移未执行前，限流代码会自动放行（fail-open），登录与注册不受影响；
-- 执行后限流立即生效，无需重新部署。
create table if not exists public.auth_rate_limits (
  key text primary key,
  attempts integer not null default 0,
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.auth_rate_limits enable row level security;

-- 只由服务端 service_role 读写；不建任何公开策略，匿名用户无法读写。
grant select, insert, update, delete on table public.auth_rate_limits to service_role;
