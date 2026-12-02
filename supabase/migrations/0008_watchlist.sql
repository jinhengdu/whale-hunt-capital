-- 0008 个人自选：登录用户收藏的 crypto / 美股科技股 / A 股标的。
create table if not exists public.watchlist (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members(id) on delete cascade,
  symbol text not null,
  market text not null check (market in ('crypto', 'usstocks', 'ashares')),
  created_at timestamptz not null default now(),
  unique (member_id, symbol, market)
);
create index if not exists watchlist_member_idx on public.watchlist (member_id, created_at desc);

-- 只允许 service_role（服务端）访问：开启 RLS 且不建任何公开策略。
alter table public.watchlist enable row level security;
