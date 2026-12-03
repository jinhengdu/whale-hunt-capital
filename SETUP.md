# 上线前准备（站长自己做的三件事）

网站代码已经写好了，但下面三件事必须由你本人操作，我做不了：

## 1. Supabase：建免费项目并建表

1. 打开 https://supabase.com ，用 GitHub 账号登录，点 **New project**。
2. 项目名填 `whale-hunt-capital`，数据库密码自己设一个并记好（只用来管理数据库，不用填进网站），地区选 Singapore，点创建，等几分钟。
3. 左侧点 **SQL Editor** → **New query**，把本仓库 `supabase/schema.sql` 的全部内容粘贴进去，点 **Run**。看到成功提示即建好十一张表：`members`（账号）、`email_codes`（邮箱验证码）、`sessions`（登录会话）、`planet_posts`（星球讨论区帖子）、`watchlist`（个人自选）、`reports`（研究报告）、`predictions` 与 `prediction_corrections`（观点验证）、`strategies`（交易策略，含 6 条种子策略）、`code_requests`（验证码发送队列）、`auth_rate_limits`（登录与高频接口限流）。
   - 如果之前已经执行过旧版 `schema.sql`，再按顺序单独执行 `supabase/migrations/` 里的 0007–0013 补建缺失的表即可（0007 星球、0008 自选、0009 报告、0010 观点验证、0011 策略含种子数据、0012 验证码发送队列、0013 登录限流）。其中 0013 必须单独执行一次，登录暴力破解限流（同一账号失败 10 次、同一 IP 失败 5 次后锁定 15 分钟）才生效；没执行前限流自动放行，登录不受影响。
4. 左侧 **Project Settings** → **API**，复制两项备用：
   - **Project URL**（形如 `https://xxx.supabase.co`）
   - **service_role** key（点 Reveal 复制；注意是 service_role，不是 anon）

## 2. Gmail：开应用专用密码（备用，暂时可不配）

验证码现在改由站长的 Muse 定时任务发送，不再走网站自己的 SMTP，所以应用专用密码暂时可以不配：用户点获取验证码后，网站把请求排进 `code_requests` 队，Muse 每分钟取队、生成 6 位验证码、从 jinghengdu8@gmail.com 发出，再把验证码哈希经内部接口存回数据库；用户在网站上填码，网站照常验码、建账号。

以后如果想改回网站自己发，再按下面步骤生成应用专用密码并填进 Vercel（代码里 `lib/mail.ts` 保留着，走 SMTP 的那条路还在）：

1. 打开 https://myaccount.google.com ，确认登录的是 jinghengdu8@gmail.com。
2. 左侧 **安全性** → **两步验证**，按提示开启（如果已开直接下一步）。
3. 同一页找到 **应用专用密码**（在两步验证下方），选应用「邮件」、设备「其他」，点生成。
4. 复制生成的 16 位密码备用。这不是你的 Gmail 登录密码，不要把这个密码发给任何人，也不要写进代码或聊天记录之外的任何地方。

## 3. Vercel：注册账号（部署用）

1. 打开 https://vercel.com ，点 **Sign Up**，选 **Continue with GitHub**，用 jinhengdu 这个 GitHub 账号授权登录。
2. 注册好就行，导入仓库那一步我会再跟你说；也可以先不用管，等代码推上去以后再操作。

## 部署时要填的环境变量（共 7 项）

在 Vercel 项目设置 → Environment Variables 里逐项填入：

| 变量名 | 填什么 |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | 第 1 步复制的 Project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | 第 1 步复制的 service_role key（只放服务端） |
| `GMAIL_USER` | jinghengdu8@gmail.com |
| `GMAIL_APP_PASSWORD` | 第 2 步生成的 16 位应用专用密码（备用：验证码改由 Muse 发送后，暂时可不配） |
| `MODERATION_SECRET` | 星球讨论区审核接口专用密钥：任意随机长字符串（建议 32 位以上，用密码管理器生成）。审核任务调用审核接口时用请求头 `x-planet-moderate-secret` 携带它；不配这个变量时审核接口不可用（发帖和看帖不受影响）。 |
| `CODE_ISSUE_SECRET` | 验证码发码内部接口专用密钥：任意随机长字符串（建议 32 位以上，用密码管理器生成）。Muse 发码任务调用发码接口时用请求头 `x-code-issue-secret` 携带它；不配这个变量时发码接口不可用（注册/重置密码拿不到验证码）。 |
| `FRED_API_KEY` | FRED 官方 API Key：在 https://fred.stlouisfed.org 免费注册后获得（API Keys 页面）。只放服务端；不配时美债收益率与宏观研究页面显示「待配置」，其余功能不受影响。 |

## 安全防护说明

- 登录防暴力破解：同一账号连续失败 10 次、或同一 IP 连续失败 5 次后锁定 15 分钟（计数存在 `auth_rate_limits` 表，需执行迁移 0013 才生效；未执行时限流自动放行）。邮箱查重（每小时同一 IP 30 次）与验证码请求（每小时同一 IP 20 次）也有窗口限流。
- 全站安全响应头：Content-Security-Policy、X-Frame-Options、X-Content-Type-Options、Referrer-Policy、Permissions-Policy、Strict-Transport-Security（见 `next.config.ts`）。
- 密码只存 PBKDF2 加盐哈希；登录会话为服务端随机 token（httpOnly Cookie，30 天）；写报告/策略/观点验证仅限内部研究账号；数据库只通过服务端访问，密钥不进浏览器。

## 验证码改由 Muse 发送（新流程）

- 用户在注册/忘记密码页点「发送验证码」后，网站不再自己发邮件：只校验邮箱、做 60 秒限频，然后把请求排进 `code_requests` 表（状态 pending），页面提示「验证码将在1分钟内发送到你的邮箱」。
- 站长的 Muse 每分钟跑一次发码任务：`GET /api/auth/code-queue` 取待发送的请求（请求头 `x-code-issue-secret`，每组邮箱+用途只取最新一条）；生成 6 位验证码，从 jinghengdu8@gmail.com 发出；再 `POST /api/auth/issue-code` 把验证码的 PBKDF2 哈希存入 `email_codes`（10 分钟有效、错 5 次作废）。
- 用户在网站上填码，网站按原来的逻辑验码、建账号或重置密码；`lib/verify-code.ts`、注册、登录、重置密码路由都不用动。
- 发码接口（`GET /api/auth/code-queue`、`POST /api/auth/issue-code`）只认 `CODE_ISSUE_SECRET`，不要把这个密钥发给任何人，也不要写进代码。

## 星球讨论区说明

- 导航里的「星球」是公开讨论区：注册用户登录后可以发帖，所有人都可以看到帖子。
- 发帖模式是先发后审：帖子创建后立即对所有人可见，同时进入待审核状态，站长会在 5 分钟内完成审核；不合规的会被删除，不再展示。
- 发帖前有关键词过滤（涉政敏感、色情、暴力、辱骂、广告引流、承诺收益等），命中会直接拒绝并提示类别；每人 1 分钟最多发 1 帖、每天最多 20 帖。
- 审核接口（`GET/POST /api/planet/moderate`）只认 `MODERATION_SECRET`，不要把这个密钥发给任何人，也不要写进代码。

## 本地开发（可选）

```bash
npm install
cp .env.example .env.local   # 按上表填好七项（FRED_API_KEY、GMAIL_APP_PASSWORD 可先空着）
npm run dev
```

打开 http://localhost:3000 ，点右上角「登录 / 注册」即可测试注册流程。
测试时请用真实邮箱注册一遍，确认能收到验证码、能登录、退出后能重新登录。

## 账号说明

- 注册用户是普通账号（role=user），登录后可看公开内容、用自选和星球；内部研究账号（role=internal）可撰写/编辑研究报告、交易策略、观点验证，并查看仅内部可见的内容。
- 内部账号不在公开站创建：公开站没有创建内部账号的入口。内部账号由站长在 Supabase 后台 `members` 表里直接配好（role 设为 internal，用户名可用邮箱）；登录时用用户名或邮箱 + 密码均可。
- 一个邮箱只能注册一个账号；重复注册会在发验证码前和提交时都被拦下。
- 忘记密码时用注册邮箱收重置验证码，重置后旧的登录状态全部注销。
