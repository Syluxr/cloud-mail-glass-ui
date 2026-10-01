# Cloud Mail Glass UI · 独立邮箱前端

基于 [maillab/cloud-mail](https://github.com/maillab/cloud-mail) 已有 API 的独立邮箱界面，使用 Vue、TypeScript 和同源网关。支持 Cloudflare Workers 或 Vercel 部署；原邮件后端继续运行在 Cloudflare。昵称、头像、站点外观和会话撤销状态保存在独立的 Turso 数据库。

本项目不复制或修改上游的前端、后端源码及数据库结构。原 Cloud Mail 前端可以继续使用；新界面的资料和外观不会改变原前端。

## 功能

- 邮箱：收件箱、已发送、搜索、星标、阅读、写信、附件上传和授权下载，适配电脑及手机。
- 个人资料：点击头像修改昵称、上传、裁剪或移除头像；生产环境跨设备保存。普通用户所有布局均隐藏管理入口。
- 用户管理：创建用户、选择已有角色、停用与恢复、设置密码、随机重置密码、永久删除及查看指定用户邮件。
- 邮件管理：搜索并选择用户，精确匹配用户 ID 和完整邮箱，阅读正文、下载附件；管理员阅读不修改用户未读状态。
- 站点外观：默认渐变、纯色、自定义背景，以及实色、透明、磨砂卡片；支持预览、保存、取消和恢复默认。保存后登录页、邮箱、管理页统一生效。
- 管理权限：沿用上游权限键控制页面和操作，网关每次重新核验。当前管理员及上游根管理员受到停用、删除保护。

生产配置和联调需要自行部署的 Cloud Mail API、Turso 数据库及平台账户。仓库内的演示界面、自动化测试和构建结果不能代替真实上线验收。

## 架构与兼容范围

| 部署方式 | 静态界面 | 同源 API 网关 | 原邮件后端 | 新界面存储 |
| --- | --- | --- | --- | --- |
| Cloudflare | Workers Static Assets | Workers，入口 `worker/index.ts` | 已有 Cloud Mail Worker | Turso |
| Vercel | `dist-vercel/` | Node.js Function，入口 `api/gateway.ts` | 已有 Cloud Mail Worker | Turso |

两种网关共享 `server/gateway.ts`，浏览器始终请求本站的 `/api/*` 和 `/__app/*`，无需把后端令牌或 Turso 密钥交给浏览器，也无需为了此界面开放后端 CORS。

上游接口基准为提交 [ec7a2bb17c950576c38d7308128cac7696fea169](https://github.com/maillab/cloud-mail/tree/ec7a2bb17c950576c38d7308128cac7696fea169)。兼容性依据该版本的登录、权限、用户、邮件、角色和设置接口；升级上游后应重新联调。上游部署与邮件域名配置请参照 [Cloud Mail 文档](https://doc.skymail.ink)。

Turso 仅保存资料、外观、有限图片和会话版本；不保存用户密码、邮件正文、邮件附件或上游登录令牌。图片经过检查后以内联数据保存在资料或外观记录中，替换时覆盖旧记录，无需额外图片托管。

## 本地启动与验证

使用 Node.js **24.18.0** 和 pnpm **11.24.0**，与 Cloudflare 构建环境保持一致。项目通过 `package.json` 的 `packageManager` 固定 pnpm 版本。首次下载项目后，在项目根目录运行：

```powershell
pnpm install --frozen-lockfile
Copy-Item -LiteralPath '.dev.vars.example' -Destination '.dev.vars'
pnpm dev
```

打开终端显示的地址。默认 `APP_MODE=demo`，登录页分别提供普通邮箱和管理员体验入口。演示模式不会访问真实邮箱或 Turso；用户、邮件等管理数据是示例数据，刷新会重新初始化。演示资料和外观保存在当前浏览器的 localStorage，仅用于体验，无法跨设备同步。切换为生产模式后不会把演示数据迁入真实账号。

```powershell
pnpm test
pnpm build:cloudflare
pnpm build:vercel
pnpm exec wrangler deploy --dry-run
```

`pnpm test` 包含单元、网关、安全与 Cloudflare workerd 烟雾测试。`build:cloudflare` 产物位于 `dist/`；`build:vercel` 使用独立 Vite 配置，产物位于 `dist-vercel/`。开发服务可用 Ctrl+C 停止。

## 生产环境变量

所有配置都属于**服务端**，不要使用 `VITE_*` 前缀。本地 `.env.local`、`.dev.vars` 已被版本库忽略；不要提交填入真实密钥的文件。

| 变量 | 设置方法和用途 |
| --- | --- |
| `APP_MODE` | 生产填 `production`，演示填 `demo`。缺失时按生产处理，配置不完整会拒绝受保护请求。 |
| `BACKEND_API_BASE` | 原 Cloud Mail API 根地址，例如 `https://mail-api.example.com/api`，必须 HTTPS。 |
| `BACKEND_INSTANCE` | 后端实例的稳定名称，例如 `my-mail-production`。建议必填；同一真实后端在两平台使用同一值，测试后端使用不同值。 |
| `TURSO_DATABASE_URL` | 独立数据库 URL，支持 Turso 提供的 `libsql://...` 或 HTTPS；网关转换为 HTTPS 访问。 |
| `TURSO_AUTH_TOKEN` | 此独立数据库的读写令牌，不能使用只读令牌。定期轮换并在两平台更新。 |
| `SESSION_SECRET` | 32 个随机字节编码为 **64 位十六进制**，用于会话加密，不能使用普通密码。 |
| `ALLOWED_ORIGINS` | 可选的本站访问来源清单，用逗号分隔，如 `https://mail.example.com,https://project.vercel.app`；只写协议、域名和端口，不加路径或结尾斜杠，不支持通配符。 |

`BACKEND_INSTANCE` 是数据隔离的关键：它与用户 ID 共同确定资料和撤销状态。切换部署域名或后端 API 域名时保持该值；改变它会切换到另一套记录并使现有会话失效。若同时上线 Cloudflare、Vercel，两者共用 Turso 和此值，资料及账号撤销才能同步；Cookie 仍按各自网站域名分别登录。会话密钥可以按站点独立生成，数据库备份不包含它。

未设置 `ALLOWED_ORIGINS` 时，写请求仍必须与当前网站同源；设置后会进一步限制可访问网关的网站域名。Vercel 预览域名需要明确加入清单。建议预览环境连接专用测试后端和数据库，避免测试操作影响生产用户。

在自己的终端生成会话密钥，并保存到平台的加密环境变量：

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

## 先初始化独立 Turso 数据库

1. 在 [Turso](https://turso.tech/) 选择 Free 方案，新建数据库，例如 `cloud-mail-ui`。不要连接 Cloud Mail 原有的 D1。
2. 复制该数据库的 URL，并生成具有读写权限的数据库令牌。
3. 在根目录复制 `.env.example` 为 `.env.local`，填入 URL 和令牌，再执行迁移：

```powershell
Copy-Item -LiteralPath '.env.example' -Destination '.env.local'
pnpm db:migrate
```

迁移脚本仅读取 `TURSO_DATABASE_URL`、`TURSO_AUTH_TOKEN`，执行 `migrations/001_app.sql`。它在**新数据库**创建 `app_access`、`app_documents` 两张表，不触及上游数据。当前迁移可重复运行；生产请求不会自动创建表。

也可按 [Turso CLI 安装说明](https://docs.turso.tech/cli/installation) 安装并登录，然后创建数据库、获取地址和令牌：

```text
turso auth login
turso db create cloud-mail-ui
turso db show cloud-mail-ui --url
turso db tokens create cloud-mail-ui --expiration 30d
```

这里的 30 天令牌到期前需要轮换；有效期可按运维方式调整。Windows 无需为初始化安装额外数据库程序，直接使用控制台和本项目迁移脚本即可。[创建数据库](https://docs.turso.tech/cli/db/create) · [数据库令牌](https://docs.turso.tech/cli/db/tokens/create)

## 部署到 Cloudflare Workers

采用 **Workers + Static Assets**，需要网关运行时；仅上传静态文件无法完成生产登录和管理操作。

1. 完成 Turso 初始化，确认原 Cloud Mail API 可正常使用。
2. 查看 `wrangler.jsonc`，按需修改独立 Worker 名称 `cloud-mail-glass-ui`。不要使用现有 Cloud Mail Worker 的名称。
3. 登录正确的 Cloudflare 账户，逐个写入服务端配置。命令会提示输入值；首次提示创建此独立 Worker 时，可按提示创建：

```powershell
pnpm exec wrangler login
pnpm exec wrangler secret put BACKEND_API_BASE
pnpm exec wrangler secret put BACKEND_INSTANCE
pnpm exec wrangler secret put TURSO_DATABASE_URL
pnpm exec wrangler secret put TURSO_AUTH_TOKEN
pnpm exec wrangler secret put SESSION_SECRET
```

如使用明确的域名清单，再执行 `pnpm exec wrangler secret put ALLOWED_ORIGINS`。生产 `APP_MODE=production` 已在 Wrangler 配置中设置，本地 `.dev.vars` 不会替代已部署的环境变量。

4. 检查并部署：

```powershell
pnpm build:cloudflare
pnpm exec wrangler deploy --dry-run
pnpm deploy
```

5. 打开返回的 `workers.dev` 地址，访问 `/__app/config`，应返回 `mode: production`、`platform: cloudflare`。用专用测试账号检查登录、资料、权限与附件。

也可以在 Cloudflare 的 **Workers & Pages → 该 Worker → Settings → Variables and Secrets** 中设置相同变量后重新部署。

连接 Git 的 Workers 构建使用仓库的 `master` 分支和根目录 `/`。在 **Settings → Build → Build Variables and Secrets** 中为生产及预览构建设置 `PNPM_VERSION=11.24.0`、`NODE_VERSION=24.18.0`；这些是构建变量，前述后端与数据库配置仍属于运行时变量。Cloudflare 的工具版本应显式设置，不能仅依赖 `packageManager` 字段。

| 构建设置 | 值 |
| --- | --- |
| 依赖安装 | 自动执行 `pnpm install --frozen-lockfile` |
| Build command | `pnpm --version && pnpm build:cloudflare` |
| Production deploy command | `pnpm exec wrangler deploy` |
| Preview deploy command | `pnpm exec wrangler preview` |

`wrangler.jsonc` 包含预览部署必需的空 `previews` 区块。预览运行时配置需使用测试后端与数据库，并按需单独填写；生产运行时变量和密钥不会自动继承。[Workers 预览配置](https://developers.cloudflare.com/workers/previews/configuration/)

`pnpm-workspace.yaml` 显式声明根包，并允许 `esbuild`、`workerd` 的必要安装脚本。若安装阶段报 `packages field missing or empty`，检查部署提交是否包含该声明，并确认构建变量中的 pnpm 版本。[Cloudflare 构建镜像与版本设置](https://developers.cloudflare.com/workers/ci-cd/builds/build-image/#overriding-default-versions)

同一账户下已有邮件 Worker 时，可选用 Service Binding：在配置中新增 `services: [{ "binding": "MAIL_BACKEND", "service": "实际邮件Worker名称" }]`。这是独立 Worker 的绑定，不修改被绑定的邮件 Worker。该方式仍须设置稳定的 `BACKEND_INSTANCE`、Turso 和会话密钥；网关调用既有 `/api/*` 接口。跨平台复用时，Vercel 继续使用 HTTPS 后端地址。[Service Binding 文档](https://developers.cloudflare.com/workers/runtime-apis/bindings/service-bindings/)

本地真实联调：在 `.dev.vars` 中改为 `APP_MODE=production` 并填写同一组变量，再运行 `pnpm dev`。这会操作所填后端的真实账号，应使用测试环境。

## 部署到 Vercel

适用于个人、非商业使用的 Hobby 账户。**原邮件后端仍在 Cloudflare**；此处部署的是独立界面与本站 Node.js 网关。

1. 将本项目上传到自己的 Git 仓库，排除 `.env.local`、`.dev.vars`、`node_modules/` 和构建产物。
2. 在 Vercel 选择 **Add New → Project**，导入该仓库。Root Directory 选择本项目根目录；Framework Preset 选 **Other**。Node.js 最终版本由 `package.json` 的 `engines.node` 决定：当前 `>=22.12.0` 会在 Vercel 使用满足条件的最新受支持版本，核验时为 24.x，并可覆盖控制台的版本选择；本地开发使用前述 Node.js 24.18.0，以满足固定工具链及依赖的要求。[Vercel Node.js 版本规则](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions)
3. 项目会读取 `vercel.json`。如界面要求填写，配置如下：

| 项目 | 值 |
| --- | --- |
| Install Command | `pnpm install --frozen-lockfile` |
| Build Command | `pnpm build:vercel` |
| Output Directory | `dist-vercel` |
| Function | `api/gateway.ts`，Node.js，最长执行 60 秒 |

4. 在 **Environment Variables** 设置 `APP_MODE=production` 和上表中的后端实例、API、Turso URL、Turso 令牌、会话密钥；按需设置 `ALLOWED_ORIGINS`。选择 Production 环境。Preview 使用独立测试配置，或设置 `APP_MODE=demo` 仅展示演示界面。
5. 点击 Deploy。环境变量修改后必须重新部署才生效。
6. 打开 `vercel.app` 地址，检查 `/__app/config` 返回 `platform: vercel`，并直接刷新 `/mail/inbox` 和 `/admin/settings` 检查深层路由。

`vercel.json` 将两类 API 路由交给 Node.js Function，其余页面回退到 SPA，并设置安全响应头。附件网关使用流式响应；不要改成静态站点输出，也不要把 Cloudflare 的 `dist/` 当作 Vercel 输出目录。

需要 CLI 部署时，可使用官方 Vercel CLI 登录、链接本项目，在平台设置相同环境变量后执行生产部署。[Vercel 部署文档](https://vercel.com/docs/deployments) · [Node.js Functions](https://vercel.com/docs/functions/runtimes/node-js)

## 域名绑定与邮件域名

网站和邮件服务可以使用不同子域名，例如新界面 `mail.example.com`、原 API `mail-api.example.com`。

- Cloudflare：在该独立 Worker 的 **Settings → Domains & Routes** 添加 Custom Domain，使用已托管在 Cloudflare 的域名。
- Vercel：在项目 **Settings → Domains** 添加域名，按照控制台给出的 DNS 记录配置并完成验证。
- 绑定后将正式网站来源加入 `ALLOWED_ORIGINS`；若保留平台默认域名，也一并列出。
- 邮件的 MX、SPF、DKIM、DMARC 与收信路由继续按照原 Cloud Mail/发信服务配置。绑定网站域名不会自动建立邮件收发能力。

两平台提供默认域名及 HTTPS。已有自定义域名的购买、续费仍由域名注册商计费。[Cloudflare Custom Domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/) · [Vercel Domains](https://vercel.com/docs/domains)

## 使用限制与管理员操作

| 内容 | 当前项目限制 |
| --- | --- |
| Cloudflare 发信附件 | 每封全部附件原始大小合计不超过 **20 MiB**；完整 JSON 请求不超过 **30 MiB** |
| Vercel 发信附件 | 原始大小合计不超过 **2.5 MiB**；完整 JSON 请求不超过 **4,000,000 字节** |
| 单封附件数量 | 不超过 10 个 |
| 头像 | PNG/JPEG/WebP，裁剪压缩为 256×256 以内，最多 128 KiB |
| 背景 | PNG/JPEG/WebP，最长边 2560 像素以内，最多 1 MiB |
| 图片类型 | 拒绝 SVG 和动态图片，前端压缩后服务端重新验证 |

1 MiB = 1,048,576 字节。附件经 base64 编码会增大，正文和文件名也占请求空间，因此不能仅按原文件大小判断。Vercel 官方 Function 请求体上限为 4.5 MB，本项目采用更低的请求上限留出空间；平台会先拦截超限请求。Cloudflare 的业务上限也不代表 Workers Free 的 CPU 限额一定能处理边界请求，真实上线应测试典型和最大附件；超过免费运行限制时应减少附件大小，保持免费方案。[Vercel 请求限制](https://vercel.com/docs/functions/limitations) · [Cloudflare Free 限制](https://developers.cloudflare.com/workers/platform/limits/)

创建用户需要上游已有角色以及相应创建权限，初始密码至少 12 位。停用保留数据，恢复后用户需要重新登录。设置密码或随机重置同样撤销此新界面的旧会话；随机密码为 20 位，只在成功后的当前弹窗展示和复制，关闭后不再显示。

永久删除需要输入目标完整邮箱，会调用上游删除接口移除账号、邮箱、邮件及关联数据，不能通过“恢复”撤销。网关先停用再删除；若第二步失败，页面明确显示“已停用，删除未完成”，检查真实状态后再决定是否重试。不要把停用与永久删除混用。

外观预览只影响当前页面，点击保存才发布；其他在线用户在重新进入页面、窗口恢复焦点或最长约 60 秒内读取更新。保存冲突会要求重新加载，不覆盖另一窗口的修改。

## 会话、失败恢复与数据边界

会话 Cookie 为 AES-GCM 加密、带完整性保护的 `Secure; HttpOnly; SameSite=Strict` Cookie，最长 7 天。每次受保护请求检查 Turso 主库的账号状态和会话版本，并重新向上游核验身份与权限。停用、改密、删除、退出会撤销旧版本；恢复账号不会使旧会话复活。数据库无法读取时，受保护请求返回错误，不放行缓存身份。原前端仍沿用上游的凭据清除与 KV 一致性机制，不能据此承诺原前端全球即时退出。

对同一用户的管理操作具有 **3 分钟操作锁**。操作开始先阻止该用户使用新网关，再调用上游；上游与 Turso 无法组成共同事务。如果网络中断、函数超时或部分写入失败，账号可能继续被新网关阻止：

1. 先刷新用户列表，检查上游是否已停用、删除或改密，不重复创建或删除。
2. 若提示另一项操作仍在处理，等待该操作结束；进程异常时最迟 3 分钟后可重新取得操作锁。
3. 确认目标仍存在后重新执行需要的操作。要恢复登录，请完成一次成功的“恢复”；若上游列表显示启用但本应用仍拦截，可先停用，再恢复，使两处状态一致。
4. 重新登录验证结果。锁到期只允许后续操作，不会自动解除账号阻止状态。

网关裁剪用户列表中的密码哈希、盐值等敏感字段，拒绝跨源写入及未列入白名单的 API。邮件 HTML 经净化后放入无脚本 sandbox iframe，远程图片默认不加载；附件先核验归属，再流式下载。已有上游公开资源地址、原前端权限行为仍由上游负责，本项目不会修改这些接口。

## 免费额度与费用范围

**核验日期：2026-09-30。** 按本方案使用个人非商业账户、已有域名，并将全部用量控制在免费额度内。无需为本独立界面购买付费图片服务或新增 R2 存储；资料和背景由 Turso 承载。

| 服务 | 免费额度及关键条件 | 官方来源 |
| --- | --- | --- |
| Cloudflare Workers Free | 网关请求 100,000/天；每次调用 10 ms CPU；账户内 Worker 共享请求额度。静态资源请求免费。 | [Workers Pricing](https://developers.cloudflare.com/workers/platform/pricing/) |
| Vercel Hobby | 个人非商业；100 GB Fast Data Transfer、1,000,000 Function 调用、4 CPU 小时、360 GB 小时内存等包含用量；超限通常需等待额度恢复。 | [Hobby Plan](https://vercel.com/docs/plans/hobby) |
| Turso Free | 100 个数据库、总存储 5 GB、每月 5 亿行读取/1,000 万行写入；1 天时间点恢复。 | [Turso Pricing](https://turso.tech/pricing?frequency=monthly) |
| 上游 Workers KV | 100,000 次读取/天，写入、删除、列举各 1,000 次/天，存储 1 GB。 | [KV Pricing](https://developers.cloudflare.com/workers/platform/pricing/#workers-kv) |
| 上游 D1 | 每天 500 万行读取、10 万行写入，账户总存储 5 GB；另有每数据库限制。 | [D1 Pricing](https://developers.cloudflare.com/d1/platform/pricing/) |
| 上游 R2 Standard | 每月 10 GB 月存储、100 万 Class A、1,000 万 Class B；公网出站免费。免费额度以外可能计费。 | [R2 Pricing](https://developers.cloudflare.com/r2/pricing/) |
| 上游 Resend Free | 每月 3,000 封，每天 100 封，3 个域名。 | [Resend Pricing](https://resend.com/pricing) |

表中列出相关主要额度，并非所有限制。生产请求会消耗新网关、Turso，以及原后端的请求和读写额度；账号状态安全读取使用主库写事务，资料和外观刷新也会增加请求量。个人免费部署需在各平台 Usage 中持续检查用量，并选择 Free/Hobby，不开通付费套餐或付费附加服务。

尤其是原后端的 **R2 是带免费额度的计费产品**，本项目不能替原后端强制关闭超额计费，也不能保证附件长期增长仍为零费用。严格零费用时，应在接近额度前限制上传、清理或停止相关操作；发信也需遵守 Resend 日/月限额。域名续费不在免费托管内。官方额度可能调整，部署当日以控制台和官方页为准。

## 更新、备份与回滚

更新前记录当前代码版本、平台部署版本和独立数据库备份。先在测试环境执行 `pnpm test` 和两平台构建，再按目标平台部署；Vercel Git 集成会在新提交后构建，Cloudflare 运行 `pnpm deploy`。更改环境变量后重新部署。后续版本若增加迁移，应先查看迁移内容并备份，明确只连接独立 Turso。

使用已登录的 Turso CLI 导出。Windows PowerShell 示例通过 UTF-8 文本管道保存；Linux/macOS 可直接使用官方的重定向命令：

```powershell
turso db shell cloud-mail-ui .dump | Set-Content -LiteralPath './cloud-mail-ui-backup.sql' -Encoding utf8
```

```bash
turso db shell cloud-mail-ui .dump > cloud-mail-ui-backup.sql
```

将备份存放在私密位置，避免提交数据库中的资料、头像和状态。恢复时先创建**另一数据库**，验证表和记录，再替换部署环境中的 Turso URL、令牌：

```text
turso db create cloud-mail-ui-restored --from-dump ./cloud-mail-ui-backup.sql
turso db show cloud-mail-ui-restored --url
turso db tokens create cloud-mail-ui-restored --expiration 30d
```

恢复旧备份会回退撤销状态，因此切换恢复数据库时应**同时更换 SESSION_SECRET**，强制所有旧 Cookie 失效，并重新检查停用用户的状态。保持 `BACKEND_INSTANCE` 不变才能读取同一实例的资料。[Turso 导出与恢复](https://docs.turso.tech/cli/db/shell) · [从 dump 创建数据库](https://docs.turso.tech/cli/db/create)

代码回滚可以使用平台的部署历史，或将本地代码切回已验证版本后重新构建部署；优先回滚到支持当前独立数据库结构的版本，不删除数据库来解决代码问题。本版会话格式与早期直接保存上游令牌的格式不同，升级后需重新登录；不要回滚到仍使用旧凭据处理方式的版本。原 Cloud Mail 的邮件、D1、R2 和配置需要遵循上游自己的备份方法，Turso 备份不包含这些内容。

## 常见问题与上线验收

| 现象 | 检查方法 |
| --- | --- |
| 演示能用，生产登录 503 | 检查 APP_MODE、HTTPS API 地址、64 位十六进制密钥、Turso 读写令牌及迁移是否完成。 |
| `no such table` | 核实连接的是新 Turso 数据库，运行 `pnpm db:migrate`；不要迁移上游 D1。 |
| 403 来源未授权 | ALLOWED_ORIGINS 必须包含实际访问域名的完整 origin；不要写 API 域名、路径或通配符。 |
| 普通用户看不到管理入口 | 按设计隐藏；需要上游授予相应权限，直接访问管理接口仍会被核验。 |
| 保存 409 冲突 | 资料或外观已被另一窗口修改，重新加载再编辑；管理锁冲突按上面的恢复流程检查。 |
| 登录 409 需重试 | 登录期间出现账号安全状态变更，为避免旧凭据生效会拒绝本次登录；重新输入当前密码再登录。 |
| 停用或改密后会话退出 | 正常的会话撤销；恢复用户后仍需要重新登录。 |
| Vercel 上传 413 | 缩小附件与正文；同时满足 2.5 MiB 原始附件与 4,000,000 字节完整请求限制。 |
| 刷新深层链接 404 | Cloudflare 应部署 Worker 与静态资源；Vercel 检查根目录、vercel.json 和 dist-vercel。 |
| 头像或背景没有同步 | 确认使用生产模式、相同 Turso 和 BACKEND_INSTANCE；检查保存是否成功、令牌有效期与来源清单。 |

上线前使用专用测试账号完成：普通用户入口隐藏与越权拒绝；两浏览器资料同步和外观传播；停用、改密撤销旧会话；创建、恢复、删除确认和部分失败提示；相似邮箱前缀的精确筛选；非法图片、跨源写入和上传边界；深层路由、Cookie 与流式附件下载。最后检查原 Cloud Mail 目录与原前端未被修改。

本交付包含部署代码与操作文档。没有真实后端地址、Turso 和平台配置时，只能完成本地测试、演示验收与构建预检，**尚未完成真实线上联调或生产部署**；配置这些服务后按上述验收执行。
