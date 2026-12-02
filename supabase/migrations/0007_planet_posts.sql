-- 星球讨论区：planet_posts（0007）
-- 在 Supabase 项目 → 左侧 SQL Editor → 新建查询 → 粘贴本文件全部内容 → Run。
-- 发帖模式为「先发后审」：帖子创建后 status = pending（待人工审核），
-- 但创建后立即对所有人可见；审核通过变 approved，不合规变 deleted 后不再展示。
-- 注意：service_role key 只放在服务端环境变量 SUPABASE_SERVICE_ROLE_KEY 中，
-- 绝不要写进代码、前端或提交到 Git。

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
-- 匿名用户无法读写这张表。
alter table public.planet_posts enable row level security;
