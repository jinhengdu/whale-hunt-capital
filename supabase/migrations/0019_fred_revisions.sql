-- 0019 FRED 修正快照：本站每次拉取 FRED 后，把各系列最近 12 个观测值存快照；
-- 同一观测日期数值变化即记一条修正（旧值 → 新值），供宏观页“最近修正”展示。
-- 修正几乎都发生在近期观测值：CPI 季节调整覆盖 5 年、GDP 年度修正覆盖 3 年，
-- 最近 12 个观测值（月频 12 个月、季频 3 年）覆盖了绝大多数修正场景。
-- 只允许 service_role（服务端）访问：开启 RLS 且不建任何公开策略。
-- 快照逻辑在 app/api/fred/route.ts，全程失败放行：本迁移未执行时查询报错走
-- catch，本功能静默停用，页面与接口照常工作。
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

-- 核对查询：新建表初始均为空（首次拉取后快照入库，修正出现时才有记录）。
select count(*) as snapshots_n from public.fred_snapshots;
select count(*) as revisions_n from public.fred_revisions;
