-- 0010 观点验证 Track Record：原始预测一旦发布不可修改，只能追加修正记录。
-- predictions：result/outcome 取值 pending 未决 / correct 正确 / wrong 错误。
-- prediction_corrections：追加修正记录（只增不改）。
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

-- 只允许 service_role（服务端）访问：开启 RLS 且不建任何公开策略。
alter table public.predictions enable row level security;
alter table public.prediction_corrections enable row level security;
