-- 0017 研究报告：来源引用 / 适用资产 / 研究期限 / 软删除 / 版本历史 / 审计日志
-- sources: [{title, url}]；applicable_assets: text[]；research_period: 文本（如 2026-12-03 ~ 2026-12-09（短期））
-- deleted_at: 软删除标记（DELETE 接口只填该字段，不硬删行）。
-- report_versions: 每次创建/修改后留档一份完整快照（version_no 自增），旧版本可追溯。
-- report_audit_log: 创建 / 修改 / 删除（软删除）/ 恢复的操作记录。
alter table public.reports
  add column if not exists sources jsonb not null default '[]'::jsonb,
  add column if not exists applicable_assets text[] not null default '{}',
  add column if not exists research_period text,
  add column if not exists deleted_at timestamptz;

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

create table if not exists public.report_audit_log (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.reports(id) on delete cascade,
  action text not null check (action in ('create', 'update', 'delete', 'restore')),
  actor_member_id uuid references public.members(id) on delete set null,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists report_audit_log_report_idx on public.report_audit_log (report_id, created_at desc);

-- 只允许 service_role（服务端）访问：开启 RLS 且不建任何公开策略。
alter table public.report_versions enable row level security;
alter table public.report_audit_log enable row level security;

-- 回填已发的 3 篇报告：来源为正文实际用到的数据出处；适用资产与研究期限按内容如实填写。
-- metals：金银价与美元指数来自 Yahoo Finance 公开报价；10 年期收益率来自 FRED DGS10。
update public.reports set
  sources = '[{"title":"黄金期货 GC=F — Yahoo Finance","url":"https://finance.yahoo.com/quote/GC%3DF"},{"title":"白银期货 SI=F — Yahoo Finance","url":"https://finance.yahoo.com/quote/SI%3DF"},{"title":"美元指数 DX-Y.NYB — Yahoo Finance","url":"https://finance.yahoo.com/quote/DX-Y.NYB"},{"title":"10 年期美债收益率 DGS10 — FRED","url":"https://fred.stlouisfed.org/series/DGS10"}]'::jsonb,
  applicable_assets = array['黄金', '白银', '美元指数'],
  research_period = '2026-12-03 ~ 2026-12-09（短期）'
where id = '98f16cd7-764d-4aa5-87af-de7fd12c9c6f';

-- fomc：加息概率来自 CME FedWatch；10 年期收益率来自 FRED DGS10；ADP 就业来自 ADP 全国就业报告。
update public.reports set
  sources = '[{"title":"CME FedWatch 利率概率","url":"https://www.cmegroup.com/markets/interest-rates/cme-fedwatch-tool.html"},{"title":"10 年期美债收益率 DGS10 — FRED","url":"https://fred.stlouisfed.org/series/DGS10"},{"title":"ADP 全国就业报告","url":"https://adpemploymentreport.com/"}]'::jsonb,
  applicable_assets = array['美元', '美债', '黄金'],
  research_period = '2026-12-03 ~ 2026-12-09（至 FOMC 决议）'
where id = 'd536c2c3-d0ec-428f-920d-025834cf1dd5';

-- daily：美股三大指数与金银、美元指数来自 Yahoo Finance 公开报价；美债收益率来自 FRED；A 股与科技新闻来自站内新闻聚合。
update public.reports set
  sources = '[{"title":"标普 500 ^GSPC — Yahoo Finance","url":"https://finance.yahoo.com/quote/%5EGSPC"},{"title":"纳斯达克 ^IXIC — Yahoo Finance","url":"https://finance.yahoo.com/quote/%5EIXIC"},{"title":"道琼斯 ^DJI — Yahoo Finance","url":"https://finance.yahoo.com/quote/%5EDJI"},{"title":"黄金期货 GC=F — Yahoo Finance","url":"https://finance.yahoo.com/quote/GC%3DF"},{"title":"白银期货 SI=F — Yahoo Finance","url":"https://finance.yahoo.com/quote/SI%3DF"},{"title":"美债收益率（2/10/30 年期）— FRED","url":"https://fred.stlouisfed.org/series/DGS10"},{"title":"站内新闻聚合（东方财富 / CNBC / BBC / MarketWatch / NewsAPI）","url":"https://whale-hunt-capital.vercel.app/news"}]'::jsonb,
  applicable_assets = array['标普500', '纳斯达克', '道琼斯', '黄金', '白银', '美元指数', 'A股'],
  research_period = '2026-12-03（当日）'
where id = '881d2a1b-e891-46b6-bbfe-29972c4e2e2b';

-- 核对查询：3 篇的 sources 均已填；新表为空（等待接口写入版本与审计记录）。
select id, kind, title, jsonb_array_length(sources) as sources_n, applicable_assets, research_period
from public.reports where deleted_at is null order by created_at desc;
select count(*) as versions_n from public.report_versions;
select count(*) as audit_n from public.report_audit_log;
