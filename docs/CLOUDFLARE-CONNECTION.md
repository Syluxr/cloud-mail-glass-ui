# Cloud Mail 连接与执行方案

日期：2026-10-02。方案采用用户确认的原后端扩展及原 D1 存储。

## 部署目标

| 项目 | 值 |
| --- | --- |
| Cloudflare 账户 | `ac487e9ee99d9e32a54e72026bae4871` |
| 独立前端 | `cloud-mail-glass-ui`，`https://mail.mourn.top` |
| 原后端 | `cloud-mail`，`https://mail.noctis.eu.cc/api` |
| Service Binding | `MAIL_BACKEND` → `cloud-mail` |
| 会话实例 / 允许来源 | `cloud-mail-production` / `https://mail.mourn.top` |
| 数据库 / 认证 | 原后端 `db` D1 / 原 `kv`、JWT |

保留原后端的管理员及域名变量、AI、D1、KV、静态前端、邮件事件、路由及每小时定时任务。两个 Worker 的 `workers.dev` 和预览 URL 均已核对关闭。JWT 密钥的轮换记录见下文。

## 接口与数据

| 后端接口 | 访问规则 | 前端入口 |
| --- | --- | --- |
| `GET/PUT /api/ui/profile` | 原认证上下文的本人资料 | `/__app/profile` |
| `GET /api/ui/appearance` | 已发布外观公开读取 | `/__app/appearance` |
| `PUT /api/ui/appearance` | 根管理员或当前 `setting:set` 权限 | `/__app/appearance` |
| `GET /api/ui/images/avatar` | 本人头像 | `/__app/images/avatar/:userId` |
| `GET /api/ui/images/background` | 已发布背景公开读取 | `/__app/images/background` |

JSON 使用 `{code,message,data}`。新接口处理器错误同时设置 HTTP 状态；原认证中间件在 HTTP 200 中返回的业务错误由网关识别。版本冲突返回 409。原后端的业务码 501 转为输入错误 400，并保留消息；实际 HTTP 501 等上游异常仍返回 502。

`ui_profiles` 以原 `user_id` 为主键，保存昵称、头像 MIME/BLOB、版本、更新时间，并随原用户物理删除级联清理。`ui_appearance` 为单条记录，保存背景类型、颜色、卡片样式、透明度、模糊、背景 MIME/BLOB、版本与更新时间。无记录返回默认值和版本 0。

首次写入和更新均使用单条 SQL 比较版本；省略图片字段保留原图，`null` 删除图片。从图片切换到颜色或渐变释放旧 BLOB。元数据查询不返回 BLOB。

## 执行顺序

1. 核对 CLI 所属账户，记录实时设置、绑定、部署版本、路由和定时任务，保存到被忽略的私密目录。
2. 导出原 `db` 绑定的 D1，记录 [Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/) 书签。
3. 执行 `mail-worker/migrations/001_ui_storage.sql`。迁移只新增两张表，可重复执行；不执行 `/init`。
4. 使用完整原仓库构建并部署后端扩展及原静态前端，保留所有生产绑定和配置。
5. 核验原网站配置、新公开外观、匿名资料拒绝、有权限的资料读写与过期版本冲突。
6. 生成 `SESSION_SECRET`，直接写入独立前端 Secret，不打印或提交值；核对生产变量及 Service Binding，部署前端。
7. 用测试账号验收登录、同步、权限、邮件和附件，检查原系统。发信只向用户指定的测试邮箱进行。

不得用上游示例中的空绑定配置覆盖生产。独立前端部署预检必须显示生产模式、真实 API、会话实例、允许来源和 Service Binding。

## 验收与回滚

| 验收 | 通过条件 |
| --- | --- |
| 登录 | Cookie 加密，令牌不出现在 JSON，真实登录和刷新成功 |
| 资料 | 重新登录及第二浏览器读取相同资料，原发件人名称不变 |
| 权限 | 普通用户不能发布外观、操作用户或读取他人头像/附件 |
| 冲突 | 相同旧版本的并发保存只接受一次，另一请求 409 |
| 撤销 | 接受原 JWT/KV 的拒绝结果，接受跨区域传播延迟 |
| 退出 | 上游故障也清除当前浏览器 Cookie |
| 外观 | 登录页匿名读取，修改卡片样式保留已有背景 |
| 邮件 | 精确匹配用户与邮箱，正文净化，附件流式下载 |
| 原系统 | 静态前端、邮件事件、D1/KV、域名、定时任务正常 |

后端发布失败时恢复上一后端代码，保留前端原版本；前端故障时恢复上一前端代码。新增表可保留。当前 JWT Secret 必须保留：禁止恢复已退役的旧明文密钥；必要时从原提交重新构建代码并保留当前 Secret，而非直接恢复旧版本全部配置。数据库恢复另行核对邮件数据及恢复点，不删除 UI 表或重建原 D1 来回滚代码。

## 执行记录

本地实现及 Cloudflare 部署已完成。52 项前端/网关单元测试、1 项 workerd 测试、7 项后端 SQLite/JWT/KV 集成测试通过，共 60 项。Cloudflare 与 Vercel 两种前端构建、原后端静态前端构建及 Worker 部署预检通过。本次未部署 Vercel。

| 已执行项目 | 记录 |
| --- | --- |
| D1 备份 | `backups/cloud-mail-before-ui-20261002.sql`，15,012 字节；本地还原成功，12 张原表行数逐一一致 |
| 备份 SHA-256 | `206bd4049a2c850508f0113acecd910285332820364805305f5ead2918cf4a06` |
| 部署前 Time Travel 书签 | `00000024-00000000-000050f8-35119b93df2e46ebbd50d2c34362d538` |
| D1 迁移 | 原 `mail` / `9e310a79-535e-4f2f-8c13-4d61fd5710c4`；只新增两张空 UI 表，原表行数保留 |
| 后端现行版本 | `17ce3cae-f696-4e4a-befb-ae3c8233439f`，包含扩展及新 JWT Secret |
| 前端现行版本 | `0dd3d787-223d-405e-afd8-edf1cbf3e727`，包含 Service Binding 和业务码 501 兼容 |
| 部署前后端版本 | `2a2d8b05-e244-4a04-a923-dc212805b9ef` |
| 部署前前端版本 | `0a992d59-64d6-48c2-8bd4-143dbcb824e2` |
| 后端来源 | 原提交 `ec7a2bb`；本地扩展 `aa0ab98` 与 GitHub `e6d5d34` 的树完全相同，树 SHA `21793ccabe909217169dcd7d3b7a9a54e48ff36f` |
| 代码审查 | [后端草稿 PR](https://github.com/Nocticur/cloud-mail/pull/1)；前端分支 `codex/connect-cloud-mail` |

CLI 的首次备份下载中断，已重新下载完整导出并验证后才迁移。Wrangler 部署差异提示曾意外回显原明文 `jwt_secret`；该值已退役，使用随机 32 字节的新密钥原子替换为 Cloudflare Secret。前端 `SESSION_SECRET` 同样在内存生成并直接写入平台，未打印其值。原 JWT/KV 认证机制沿用，已登录账号需重新登录。[Workers 设置更新接口](https://developers.cloudflare.com/api/resources/workers/subresources/scripts/subresources/script_and_version_settings/methods/edit/)

生产 HTTP 检查已确认原静态站点、原站点配置、新公开外观接口正常。新前端首页与 `/mail/inbox` 返回 HTML，`/__app/config` 为生产模式，公开外观经 Service Binding 返回 200，匿名资料请求返回 401。最终 8 项网关检查全部通过，包括跨来源写入拒绝、无效邮箱输入错误 400、同源退出安全清除 Cookie，详见 `VERIFICATION.md`。不把原站 HTTP 200 中的认证业务码 401 视为认证成功。

备份、含生产变量的设置快照、认证过程日志和详细部署证据位于本地被忽略的 `backups/`、`artifacts/cloudflare-live/`；不要提交或公开这些目录。

## 待完成的账号验收

生产 D1 目前没有用户、邮箱账户或邮件。原管理员配置为 `admin@mourn.top`，允许注册的域名为 `nocticur.eu.cc`、`noctis.eu.cc`、`caelus.eu.cc`，因此无法直接注册该管理员。已请求用户确认是否改为 `admin@noctis.eu.cc`；在确认前保留原 `admin` 变量。

账号就绪后，在原站正常注册/登录，再用相同凭据登录独立前端，完成跨设备资料、真实头像/背景、发布权限、版本冲突、会话撤销、邮件与附件验收。密码在网页输入，不发到聊天。此次未注册账号、修改管理员、发送测试邮件或绕过原认证生成令牌。

浏览器自动化运行时缺失，未完成本次生产页面的视觉交互验收；HTTP/API 检查与本地演示验收分别记录，不互相替代。

原后端主分支流水线仍会写入明文 `JWT_SECRET` 并调用 `/init`。草稿 PR 合并前，应改为保留当前平台 Secret，并使用本方案的备份及增量迁移策略，避免重新启用退役密钥。当前两端主分支均未合并，线上发布使用本次已验证的功能分支代码。
