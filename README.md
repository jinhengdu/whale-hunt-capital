# 猎鲸资本 WHALE HUNT CAPITAL

深海黑金视觉的金融研究平台第一阶段。

## 当前功能
- 响应式首页与全站导航
- 市场页面：BTC/ETH 逐秒实时行情（Binance WebSocket）+ Crypto 全市场表（Binance 前 100 USDT 对）+ 18 只美股科技股（TradingView）+ A 股指数与蓝筹（新浪）+ 贵金属与指数（Yahoo）+ 美债（FRED 日频，未配 Key 显示「待配置」）+ BTC/ETH K 线图（经本站 /api/klines 代理拉取 Binance K 线，国内可打开）+ 个人自选（登录；未登录点 ☆ 会提示去登录）
- 市场新闻页：新浪财经滚动新闻 + 东方财富快讯，分类筛选与关键词搜索，约每 3 分钟刷新
- 宏观研究页：FRED 全部 10 个系列（DGS2/DGS10/DGS30、CPI/核心 CPI、PCE/核心 PCE、GDP、失业率、非农就业），每系列卡片含最新值、观测日期与历史折线
- 量化实验室：6 个纯前端工具（仓位风险、概率、蒙特卡洛 2000 路径、凯利公式、金银比、回撤分析）
- 交易策略：Supabase strategies 表，6 条策略原文已种入；撰写/编辑仅限内部研究账号
- 研究报告：Supabase reports 表，按 kind 分类，支持公开/仅内部可见，每篇可导出 HTML（浏览器打印可另存为 PDF）
- 观点验证 Track Record：原始预测不可修改、只能追加修正；自动统计准确率、Brier Score 与概率区间命中率
- 风险管理：组合实验室（Binance 90 天日线回测）+ 压力测试（BTC -20%、加密整体 -30%、美元走强、黄金 -10%、美股 -15%）
- 经济日历：FOMC 2026-12-09、非农 2026-12-04 已知日期 + 常规发布周期说明
- 内部账号体系：members 表 role 字段区分 user/internal；登录支持用户名或邮箱 + 密码；内部账号由站长在后台数据库配好，公开站不提供创建入口；内部账号可撰写/编辑报告、策略与观点，查看仅内部可见内容
- 邮箱注册/登录系统（Supabase + Muse 发码）：注册填邮箱 → 点获取验证码后网站把请求排队，站长的 Muse 每分钟取队、生成 6 位验证码并从站长 Gmail 发出（1 分钟内到达）→ 填码、设用户名和登录密码（至少 8 位）→ 验证通过自动登录；退出后用邮箱（或用户名）加密码重新登录；忘记密码走邮箱重置验证码；未注册邮箱登录会被拒绝；一个邮箱只能注册一个账号；密码和验证码只存 PBKDF2 加盐哈希
- 研究中心、量化工具、风险管理、经济日历、观点验证等页面已做实（见上）
- 星球讨论区（公开讨论，注册用户可发帖）：先发后审、关键词过滤（涉政敏感、色情、暴力、辱骂、广告引流、承诺收益）、每人限流（1 分钟 1 帖、每天 20 帖）、审核接口用 `MODERATION_SECRET` 鉴权
- 数据来源与非投资建议提示

## 本地运行
需要 Node.js 20 或更新版本。

```bash
npm install
npm run dev
```

打开 http://localhost:3000

## 环境变量

复制 `.env.example` 为 `.env.local`（本地开发）或在 Vercel 项目设置里逐项填入。
注册/登录需要 `NEXT_PUBLIC_SUPABASE_URL`、`SUPABASE_SERVICE_ROLE_KEY`、`CODE_ISSUE_SECRET` 三项配好，否则相关接口会报服务未配置；`GMAIL_APP_PASSWORD` 是备用（验证码改由 Muse 发送后可不配，见 SETUP.md）；`MODERATION_SECRET` 只影响星球审核接口，不配也能发帖和看帖；`FRED_API_KEY` 不配时美债与宏观研究页面显示「待配置」：

- `NEXT_PUBLIC_SUPABASE_URL`：Supabase 项目 URL
- `SUPABASE_SERVICE_ROLE_KEY`：Supabase service_role key（只放服务端）
- `GMAIL_USER`：发验证码的 Gmail 账号（jinghengdu8@gmail.com）
- `GMAIL_APP_PASSWORD`：Gmail 应用专用密码（不是登录密码；备用，见 SETUP.md）
- `MODERATION_SECRET`：星球讨论区审核接口专用密钥（任意随机长字符串，只放服务端环境变量）
- `CODE_ISSUE_SECRET`：验证码发码内部接口专用密钥（任意随机长字符串，只放服务端环境变量）
- `FRED_API_KEY`：FRED 官方 API Key（在 fred.stlouisfed.org 免费注册获得；只放服务端环境变量）

上线前站长要自己做的事见 [SETUP.md](SETUP.md)：建 Supabase 免费项目并执行 `supabase/schema.sql`、开 Gmail 应用专用密码、注册 Vercel 账号。

## Binance 数据说明
使用 Binance 公共市场数据接口，不需要 API Key 或交易权限。
当前通过 `/api/market` 服务端路由请求 `https://data-api.binance.vision`。
免费公开接口的使用限制、可用性和商业展示权限需按 Binance 最新条款核实。公开上线前应确认公开展示/再分发许可。

## 后续工作
1. 核实各市场数据源授权后再公开展示。
2. 在 Supabase 执行迁移 0007–0013（星球、自选、报告、观点验证、策略、验证码发送队列、登录限流）后，上述功能才可完整使用；`supabase/schema.sql` 已包含全部 11 张表。其中 0013（登录限流）必须单独执行一次才生效，执行前限流自动放行、登录不受影响。
3. 安全防护：登录暴力破解限流（同一账号失败 10 次、同一 IP 失败 5 次后锁定 15 分钟）、邮箱查重与验证码请求的 IP 窗口限流、写接口字段长度上限、全站安全响应头（见 `next.config.ts`）。

## 部署
推送到 GitHub 后，可导入 Vercel 部署。部署前按 [SETUP.md](SETUP.md) 配好 7 个环境变量；不配环境变量也能部署，但注册/登录功能不可用（星球发帖和看帖也不可用，审核接口需另配 `MODERATION_SECRET`；美债与宏观数据需另配 `FRED_API_KEY`）。
