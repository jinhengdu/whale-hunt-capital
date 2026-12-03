-- 0014 自选 market 增加 global：黄金/白银/指数可收藏。
-- v1.9 把 global 加进了 /api/watchlist 的白名单，但建表（0008）的 check 约束
-- 仍只允许 crypto/usstocks/ashares，导致已登录用户在详情页加黄金等全球品种自选时，
-- 数据库插入被 check 约束拒绝（502），页面显示“加入自选失败，请稍后再试”。
alter table public.watchlist drop constraint watchlist_market_check;
alter table public.watchlist add constraint watchlist_market_check
  check (market in ('crypto', 'usstocks', 'ashares', 'global'));
