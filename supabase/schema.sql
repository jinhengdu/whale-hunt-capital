-- 猎鲸资本：Supabase 建表脚本
-- 在 Supabase 项目 → 左侧 SQL Editor → 新建查询 → 粘贴本文件全部内容 → Run。
-- 注意：service_role key 只放在服务端环境变量 SUPABASE_SERVICE_ROLE_KEY 中，
-- 绝不要写进代码、前端或提交到 Git。

-- 成员账号：一个邮箱只能注册一个账号（email 唯一约束兜底）
create table if not exists public.members (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  username text not null unique,
  password_hash text not null,
  role text not null default 'user' check (role in ('user', 'internal')),
  created_at timestamptz not null default now()
);

-- 邮箱验证码：密码与验证码都只存 PBKDF2 加盐哈希，绝不明文
create table if not exists public.email_codes (
  id bigint generated always as identity primary key,
  email text not null,
  purpose text not null check (purpose in ('register', 'reset')),
  code_hash text not null,
  expires_at timestamptz not null,
  attempts int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists email_codes_email_purpose_idx
  on public.email_codes (email, purpose, created_at desc);

-- 登录会话：登出删单条；重置密码删该账号全部会话
create table if not exists public.sessions (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists sessions_member_idx on public.sessions (member_id);

-- 图形验证码挑战（注册防机器人）：答案只存 PBKDF2 哈希，5 分钟有效，
-- 错 5 次作废，用过一次即作废
create table if not exists public.captcha_challenges (
  id uuid primary key default gen_random_uuid(),
  code_hash text not null,
  expires_at timestamptz not null,
  attempts int not null default 0,
  used boolean not null default false,
  created_at timestamptz not null default now()
);

-- 星球讨论区：先发后审。帖子创建后 status = pending（待人工审核），但立即对所有人可见；
-- 审核通过变 approved，不合规变 deleted 后不再展示。
create table if not exists public.planet_posts (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members(id) on delete cascade,
  title text not null,
  content text not null,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'deleted')),
  delete_reason text,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);
create index if not exists planet_posts_status_created_idx
  on public.planet_posts (status, created_at desc);

-- 只允许 service_role（服务端）访问：开启 RLS 且不建任何公开策略，
-- 匿名用户无法读写这五张表。
alter table public.members enable row level security;
alter table public.email_codes enable row level security;
alter table public.sessions enable row level security;
alter table public.captcha_challenges enable row level security;
alter table public.planet_posts enable row level security;
