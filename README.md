# Cloud Mail Glass UI

Vue、TypeScript 邮箱界面，通过同源网关连接已部署的 Cloud Mail。生产资料和外观由原后端的 D1 保存，登录与权限沿用原后端的 JWT、KV 机制。

连接目标：前端 `https://mail.mourn.top`，后端 `https://mail.noctis.eu.cc/api`。上线步骤与回滚见 [Cloudflare 连接方案](docs/CLOUDFLARE-CONNECTION.md)，实际检查见 [验证记录](docs/VERIFICATION.md)。

## 功能与架构

- 收件箱、已发送、搜索、星标、阅读、写信、附件上传及授权下载。
- 昵称、头像裁剪及移除，生产资料跨设备同步。
- 用户创建、角色选择、停用、恢复、改密、永久删除及指定用户邮件查询。
- 渐变、纯色、图片背景，实色、透明、磨砂卡片，预览和发布。
- 原权限键、管理员保护、精确邮件归属检查、正文净化及流式附件下载。

| 部署 | 界面 | 同源网关 | 业务与存储 |
| --- | --- | --- | --- |
| Cloudflare | Workers Static Assets | `worker/index.ts` | 原 Cloud Mail Worker、D1、KV |
| Vercel | `dist-vercel/` | `api/gateway.ts`，Node.js | 同一 Cloud Mail HTTPS API |

适配器共享 `server/gateway.ts`。浏览器只请求本站 `/api/*`、`/__app/*`。Cloudflare 使用 `MAIL_BACKEND` Service Binding，并以真实后端主机名构造请求；Vercel 使用 HTTPS。

后端基准为 [Nocticur/cloud-mail 的 ec7a2bb](https://github.com/Nocticur/cloud-mail/tree/ec7a2bb17c950576c38d7308128cac7696fea169)。必须先安装 UI 扩展和 D1 迁移。本版资料只改变新界面的昵称和头像，外观只改变新界面；原账户名称、发件人、邮件与站点设置仍由原接口管理。

## 开发与验证

使用 Node.js 24、pnpm 11.24.0。Cloudflare 构建变量固定为 `NODE_VERSION=24.18.0`、`PNPM_VERSION=11.24.0`。

```powershell
pnpm install --frozen-lockfile
Copy-Item -LiteralPath '.dev.vars.example' -Destination '.dev.vars'
pnpm dev
```

示例为 `APP_MODE=demo`，资料和外观保存在浏览器 localStorage，不迁入生产。开发配置移除生产 Service Binding；真实联调通过 `.dev.vars` 指定 HTTPS 后端，并使用测试账号。

```powershell
pnpm test
pnpm build:cloudflare
pnpm build:vercel
pnpm exec wrangler deploy --dry-run
```

Cloudflare 产物为 `dist/`，Vercel 为 `dist-vercel/`。此次只上线 Cloudflare，保留 Vercel 适配器兼容性。

## 服务端配置

| 变量或绑定 | 用途 |
| --- | --- |
| `APP_MODE` | 生产 `production`，演示 `demo` |
| `BACKEND_API_BASE` | 以 `/api` 结尾的真实 HTTPS API，Service Binding 也需要它 |
| `BACKEND_INSTANCE` | 会话所属后端的稳定名称；改变此值使旧 Cookie 失效 |
| `SESSION_SECRET` | 32 随机字节的 64 位十六进制，保存为平台 Secret |
| `ALLOWED_ORIGINS` | 本站 origin 清单；当前生产为 `https://mail.mourn.top` |
| `MAIL_BACKEND` | Cloudflare Service Binding，当前为 `cloud-mail` |

配置不使用 `VITE_*` 前缀，前端不持有数据库凭据。真实密钥、`.dev.vars`、`.env.local`、备份及构建产物不可提交。

## 上线与会话

先记录两端版本与原后端设置，备份原 D1，再执行后端 `mail-worker/migrations/001_ui_storage.sql`。迁移只新增 `ui_profiles`、`ui_appearance`，不重建数据库，不运行 `/init`。先部署后端并验证扩展，再写入前端会话 Secret、部署前端。详见连接方案。

Cookie 使用 AES-GCM，包含原令牌、用户 ID、后端实例和到期时间，设置 `Secure; HttpOnly; SameSite=Strict`，最长 7 天。每次受保护请求重新调用原 `/my/loginUserInfo`；上游不可用时拒绝访问。HTTP 200 中的业务码 401 也会触发 Cookie 清除；原业务码 501 映射为输入错误 400 并保留提示。

停用、改密、删除和退出由原后端撤销凭据，接受 KV 跨区域一致性延迟。退出遇到上游故障仍清除当前浏览器 Cookie，但不能据此保证其他令牌副本已撤销。资料、外观用 D1 版本条件原子更新，旧版本返回 409。

删除需要完整邮箱确认，先停用再删除；删除失败会提示刷新后重试。创建、删除和发信不自动重试。

## 限制与运维

| 内容 | 限制 |
| --- | --- |
| Cloudflare 发信附件 | 原始合计 20 MiB，完整 JSON 30 MiB，最多 10 个 |
| Vercel 发信附件 | 原始合计 2.5 MiB，完整 JSON 4,000,000 字节，最多 10 个 |
| 头像 | PNG/JPEG/WebP 静态图片，128 KiB，最长边 256 像素 |
| 背景 | PNG/JPEG/WebP 静态图片，1 MiB，最长边 2560 像素 |
| 昵称 / 管理员设置密码 | 1–30 个字符 / 12–128 个字符 |

服务器检查图片类型、尺寸、动画标记及大小。D1 存 BLOB，元数据不返回图片内容；头像本人可读，已发布背景公开。附件验证归属后流式下载，HTML/SVG 强制下载；邮件正文默认移除脚本与远程跟踪图片。

代码故障通过 Workers 部署历史回滚，新 UI 表可保留。D1 恢复会影响原邮件数据，须核对恢复点。Worker、D1、KV 用量计入现有套餐，本方案不新增数据库或图片托管服务。

生产 503 检查地址、绑定、会话 Secret、扩展与迁移；409 刷新最新版本后编辑；挑战页通过浏览器核对具体规则，不关闭全站保护来完成连接测试。
