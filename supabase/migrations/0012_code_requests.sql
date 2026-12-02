-- 0012 验证码发送队列：网站不再自己经 SMTP 发验证码，改为把请求排队，
-- 由站长的 Muse 定时任务每分钟取队、生成 6 位验证码、从站长 Gmail 发出，
-- 再把验证码的 PBKDF2 哈希经内部接口存回 email_codes 供网站验码。
create table if not exists public.code_requests (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  purpose text not null check (purpose in ('register', 'reset')),
  status text not null default 'pending'
    check (status in ('pending', 'sent', 'superseded', 'failed')),
  created_at timestamptz not null default now(),
  processed_at timestamptz
);
create index if not exists code_requests_status_created_idx
  on public.code_requests (status, created_at);

-- 只允许 service_role（服务端）访问：开启 RLS 且不建任何公开策略。
alter table public.code_requests enable row level security;
