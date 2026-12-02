-- 0009 研究报告：登录的内部研究账号可撰写/编辑。
-- visibility：public 公开可见；internal 仅内部研究账号可见。
-- kind：daily 日报 / weekly 周报 / monthly 月报 / fomc FOMC / nfp 非农 / metals 贵金属 / case 案例 / macro 宏观。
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
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists reports_kind_created_idx on public.reports (kind, created_at desc);
create index if not exists reports_visibility_created_idx on public.reports (visibility, created_at desc);

-- 只允许 service_role（服务端）访问：开启 RLS 且不建任何公开策略。
alter table public.reports enable row level security;
