-- 0015 自选去重 + 唯一约束：同一用户同一标的只能收藏一次。
-- 背景：用户 2026-12-03 12:56 上报“我的自选”里 BTC 出现两次
-- （$58,698.02 / -2.47% 与 $58,698.01 / -2.43%，同一标的、价格还略有不同）。
-- 根因（代码核实）：
--   (1) 前端 useWatchlist.toggle 没有防重复提交：快速连点两次星星时，两次都按
--       “未收藏”发 POST；第二次的 API 响应 {ok:true, exists:true} 也被当成新收藏，
--       乐观更新又追加一行，本地 items 里 BTC 变两份；两行共用 React key
--       `crypto-BTCUSDT`，调和时一行会残留上一次拉取的价格，于是两行价格/涨跌
--       略有不同。
--   (2) API POST 是“先查后插”，并发下两次都查到不存在就都插入，唯一兜底靠
--       数据库唯一约束；而仓库 schema（0008）虽有 unique (member_id, symbol, market)，
--       线上库是否真有该约束尚未核实——若没有，并发插入会真的产生两行。
-- 本迁移先清重复行（每组留最早一行），再补唯一约束（若已存在则跳过）。
-- 执行顺序：先在线上执行本文件，再部署新代码；否则并发插入仍可能产生重复。

-- 1) 清理已有的重复行：按 (member_id, market, symbol) 分组，每组只保留
--    created_at 最早的一行（created_at 相同取 id 最小者），其余删除。
--    若没有重复，本语句不删任何行。
delete from public.watchlist
where id in (
  select id
  from (
    select id,
           row_number() over (
             partition by member_id, market, symbol
             order by created_at asc, id asc
           ) as rn
    from public.watchlist
  ) ranked
  where rn > 1
);

-- 2) 补唯一约束：若 (member_id, symbol, market) 上还没有唯一索引，则加上；
--    若已存在（0008 建表时自带），则跳过，不报错。
do $$
begin
  if not exists (
    select 1
    from pg_index i
    join pg_class c on c.oid = i.indrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'watchlist'
      and i.indisunique
      and i.indpred is null
      and (
        select array_agg(a.attname order by k.ord)
        from unnest(i.indkey) with ordinality as k(attnum, ord)
        join pg_attribute a on a.attrelid = c.oid and a.attnum = k.attnum
      ) = array['member_id', 'symbol', 'market']::text[]
  ) then
    alter table public.watchlist
      add constraint watchlist_member_id_symbol_market_key
      unique (member_id, symbol, market);
  end if;
end $$;
