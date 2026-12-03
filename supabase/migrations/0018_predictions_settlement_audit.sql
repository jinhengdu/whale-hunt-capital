-- 0018 观点验证：结算规则 / 结算时间 / 判定人 / 判定审计
-- predictions 表加 settlement_rule（结算规则文本，如“以 2026-12-09 FOMC 决议公布的利率为准”）、
-- resolved_at（结算时间）、resolved_by（判定人 member id）。
-- 新建 prediction_audit_log（判定审计）：每次首次结算 / 改判 / 改回未决都记一条
-- （时间、判定人、旧值、新值、原因）。改判须填原因，并自动追加一条修正记录，
-- 原判定留档可查。原始预测内容本身仍不可改写。
alter table public.predictions
  add column if not exists settlement_rule text not null default '',
  add column if not exists resolved_at timestamptz,
  add column if not exists resolved_by uuid references public.members(id) on delete set null;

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

-- 只允许 service_role（服务端）访问：开启 RLS 且不建任何公开策略。
alter table public.prediction_audit_log enable row level security;

-- 核对查询：新字段已建；审计表为空（等待接口写入）。
select column_name, data_type from information_schema.columns
where table_schema = 'public' and table_name = 'predictions'
  and column_name in ('settlement_rule', 'resolved_at', 'resolved_by') order by column_name;
select count(*) as audit_n from public.prediction_audit_log;
