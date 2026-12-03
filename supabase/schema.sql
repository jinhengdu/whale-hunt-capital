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
  display_name text,
  avatar_url text,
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
-- 匿名用户无法读写这四张表。
alter table public.members enable row level security;
alter table public.email_codes enable row level security;
alter table public.sessions enable row level security;
alter table public.planet_posts enable row level security;

-- 0008 个人自选
create table if not exists public.watchlist (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members(id) on delete cascade,
  symbol text not null,
  market text not null check (market in ('crypto', 'usstocks', 'ashares', 'global')),
  created_at timestamptz not null default now(),
  unique (member_id, symbol, market)
);
create index if not exists watchlist_member_idx on public.watchlist (member_id, created_at desc);
alter table public.watchlist enable row level security;

-- 0009 研究报告
create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'daily'
    check (kind in ('daily', 'weekly', 'monthly', 'fomc', 'nfp', 'metals', 'case', 'macro')),
  title text not null,
  body text not null default '',
  visibility text not null default 'public'
    check (visibility in ('public', 'internal')),
  author_member_id uuid references public.members(id) on delete set null,
  event_date date,
  sources jsonb not null default '[]'::jsonb,
  applicable_assets text[] not null default '{}',
  research_period text,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists reports_kind_created_idx on public.reports (kind, created_at desc);
create index if not exists reports_visibility_created_idx on public.reports (visibility, created_at desc);
alter table public.reports enable row level security;

-- 0017 报告版本历史：每次创建/修改后留档一份完整快照（version_no 自增）。
create table if not exists public.report_versions (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.reports(id) on delete cascade,
  version_no int not null,
  kind text not null,
  title text not null,
  body text not null default '',
  sources jsonb not null default '[]'::jsonb,
  applicable_assets text[] not null default '{}',
  research_period text,
  visibility text not null,
  event_date date,
  changed_by uuid references public.members(id) on delete set null,
  changed_at timestamptz not null default now(),
  change_note text,
  unique (report_id, version_no)
);
create index if not exists report_versions_report_idx on public.report_versions (report_id, version_no desc);
alter table public.report_versions enable row level security;

-- 0017 报告审计日志：创建 / 修改 / 删除（软删除）/ 恢复的操作记录。
create table if not exists public.report_audit_log (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.reports(id) on delete cascade,
  action text not null check (action in ('create', 'update', 'delete', 'restore')),
  actor_member_id uuid references public.members(id) on delete set null,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists report_audit_log_report_idx on public.report_audit_log (report_id, created_at desc);
alter table public.report_audit_log enable row level security;

-- 0010 观点验证
create table if not exists public.predictions (
  id uuid primary key default gen_random_uuid(),
  subject text not null,
  judgment text not null,
  horizon text not null default '',
  target_range text not null default '',
  invalidation text not null default '',
  probability numeric not null default 50 check (probability >= 0 and probability <= 100),
  result text not null default 'pending'
    check (result in ('pending', 'correct', 'wrong')),
  outcome text not null default 'pending'
    check (outcome in ('pending', 'correct', 'wrong')),
  settlement_rule text not null default '',
  resolved_at timestamptz,
  resolved_by uuid references public.members(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists predictions_created_idx on public.predictions (created_at desc);
create table if not exists public.prediction_corrections (
  id uuid primary key default gen_random_uuid(),
  prediction_id uuid not null references public.predictions(id) on delete cascade,
  note text not null,
  created_at timestamptz not null default now()
);
create index if not exists prediction_corrections_prediction_idx
  on public.prediction_corrections (prediction_id, created_at);
create table if not exists public.prediction_audit_log (
  id uuid primary key default gen_random_uuid(),
  prediction_id uuid not null references public.predictions(id) on delete cascade,
  action text not null check (action in ('create', 'resolve', 'correct', 'reopen')),
  actor_member_id uuid references public.members(id) on delete set null,
  old_outcome text,
  new_outcome text,
  reason text,
  created_at timestamptz not null default now()
);
create index if not exists prediction_audit_log_prediction_idx
  on public.prediction_audit_log (prediction_id, created_at desc);
alter table public.predictions enable row level security;
alter table public.prediction_corrections enable row level security;
alter table public.prediction_audit_log enable row level security;

-- 0011 交易策略
create table if not exists public.strategies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  family text not null default '',
  basis text not null default '',
  conditions text not null default '',
  entry_rules text not null default '',
  exit_rules text not null default '',
  invalidation text not null default '',
  position_rules text not null default '',
  stop_rules text not null default '',
  performance_note text not null default '',
  updated_at timestamptz not null default now()
);
create index if not exists strategies_family_idx on public.strategies (family);
alter table public.strategies enable row level security;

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
alter table public.code_requests enable row level security;

-- 0013 登录与高频接口限流表（持久化计数；未执行本段时限流代码自动放行）。
create table if not exists public.auth_rate_limits (
  key text primary key,
  attempts integer not null default 0,
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.auth_rate_limits enable row level security;
grant select, insert, update, delete on table public.auth_rate_limits to service_role;

-- 0019 FRED 修正快照：本站每次拉取 FRED 后，把各系列最近 12 个观测值存快照；
-- 同一观测日期数值变化即记一条修正（旧值 → 新值），供宏观页“最近修正”展示。
-- 只允许 service_role（服务端）访问：开启 RLS 且不建任何公开策略。
create table if not exists public.fred_snapshots (
  series_id text not null,
  obs_date date not null,
  value numeric not null,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  primary key (series_id, obs_date)
);
create table if not exists public.fred_revisions (
  id uuid primary key default gen_random_uuid(),
  series_id text not null,
  obs_date date not null,
  old_value numeric not null,
  new_value numeric not null,
  detected_at timestamptz not null default now(),
  unique (series_id, obs_date, old_value, new_value)
);
create index if not exists fred_revisions_detected_idx on public.fred_revisions (detected_at desc);
alter table public.fred_snapshots enable row level security;
alter table public.fred_revisions enable row level security;
