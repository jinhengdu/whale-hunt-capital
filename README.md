# 猎鲸资本 WHALE HUNT CAPITAL

深海黑金视觉的金融研究平台第一阶段。

## 当前功能
- 响应式首页与全站导航
- 市场页面：BTC/USDT、ETH/USDT
- 通过 Next.js 服务端路由读取 Binance 公共 Spot Market Data
- BTC/ETH 实时 ticker 展示、24 小时涨跌和成交量（Binance WebSocket 推送，每秒更新；断开时自动重连并回落到 2 秒轮询）
- 邮箱注册/登录系统（Supabase + Gmail SMTP）：注册填邮箱 → 先过本站自研图形验证码（5 位字符 SVG 图，防机器人批量注册，无需第三方验证码服务）→ 6 位邮箱验证码 → 设用户名和登录密码（至少 8 位）→ 验证通过自动登录；退出后用邮箱（或用户名）加密码重新登录；忘记密码走邮箱重置验证码；未注册邮箱登录会被拒绝；一个邮箱只能注册一个账号；密码和验证码只存 PBKDF2 加盐哈希
- 研究中心、量化工具、风险管理、经济日历、观点验证等页面骨架
- 星球讨论区（公开讨论，注册用户可发帖）：先发后审、关键词过滤（涉政敏感、色情、暴力、辱骂、广告引流、承诺收益）、每人限流（1 分钟 1 帖、每天 20 帖）、审核接口用 `MODERATION_SECRET` 鉴权
- 仓位风险计算器（纯前端计算）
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
注册/登录需要前四项都配好，否则相关接口会报服务未配置；`MODERATION_SECRET` 只影响星球审核接口，不配也能发帖和看帖：

- `NEXT_PUBLIC_SUPABASE_URL`：Supabase 项目 URL
- `SUPABASE_SERVICE_ROLE_KEY`：Supabase service_role key（只放服务端）
- `GMAIL_USER`：发验证码的 Gmail 账号（jinghengdu8@gmail.com）
- `GMAIL_APP_PASSWORD`：Gmail 应用专用密码（不是登录密码）
- `MODERATION_SECRET`：星球讨论区审核接口专用密钥（任意随机长字符串，只放服务端环境变量）

上线前站长要自己做的事见 [SETUP.md](SETUP.md)：建 Supabase 免费项目并执行 `supabase/schema.sql`、开 Gmail 应用专用密码、注册 Vercel 账号。

## Binance 数据说明
使用 Binance 公共市场数据接口，不需要 API Key 或交易权限。
当前通过 `/api/market` 服务端路由请求 `https://data-api.binance.vision`。
免费公开接口的使用限制、可用性和商业展示权限需按 Binance 最新条款核实。公开上线前应确认公开展示/再分发许可。

## 后续工作
1. 加入 Lightweight Charts 历史 K 线。
2. 配置 Supabase 保存研究文章、宏观数据和观点记录。
3. 增加内部成员权限与内容管理后台。
4. 对接 FRED 官方宏观数据。
5. 核实各市场数据源授权后再公开展示。

## 部署
推送到 GitHub 后，可导入 Vercel 部署。部署前按 [SETUP.md](SETUP.md) 配好 5 个环境变量；不配环境变量也能部署，但注册/登录功能不可用（星球发帖和看帖也不可用，审核接口需另配 `MODERATION_SECRET`）。
