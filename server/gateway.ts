import { capabilities, defaultAppearance } from "../shared/contracts.js";
import type {
  AdminMail,
  AdminUser,
  Appearance,
  Profile,
} from "../shared/contracts.js";
import type { SessionUser } from "../src/features/auth/types.js";
import { createSafeSettingsPatch } from "../src/features/settings/safe-patch.js";
import {
  clearSessionCookie,
  getUpstreamPath,
  isSameOriginMutation,
  readSessionCookie,
  resolveBackendUrl,
  sessionCookie,
} from "../worker/route-policy.js";
import { seal, unseal } from "./session.js";
import {
  appearanceData,
  assert,
  HttpError,
  imageData,
  numericId,
  password,
} from "./validation.js";

export interface GatewayEnv {
  APP_MODE?: string;
  PLATFORM?: string;
  BACKEND_API_BASE?: string;
  BACKEND_INSTANCE?: string;
  SESSION_SECRET?: string;
  ALLOWED_ORIGINS?: string;
  MAIL_BACKEND?: { fetch(request: Request): Promise<Response> };
}
const security = {
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "content-security-policy":
    "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
};
function json(
  data: unknown,
  status = 200,
  message = "",
  extra: HeadersInit = {},
) {
  const headers = new Headers({
    ...security,
    "content-type": "application/json; charset=utf-8",
  });
  new Headers(extra).forEach((v, k) => headers.set(k, v));
  return new Response(JSON.stringify({ code: status, message, data }), {
    status,
    headers,
  });
}
async function boundedText(
  body: ReadableStream<Uint8Array> | null,
  limit: number,
) {
  if (!body) return "";
  const reader = body.getReader(),
    decoder = new TextDecoder();
  let size = 0,
    text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        throw new HttpError(413, "请求体超过当前部署平台的限制。");
      }
      text += decoder.decode(value, { stream: true });
    }
    return text + decoder.decode();
  } finally {
    reader.releaseLock();
  }
}
const query = (values: Record<string, unknown>) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(values))
    if (v !== undefined && v !== null && v !== "") q.set(k, String(v));
  return `?${q}`;
};
const allow = (user: SessionUser, key: string) =>
  assert(
    user.permKeys?.includes("*") || user.permKeys?.includes(key),
    "当前账号没有此操作权限。",
    403,
  );
function safeUser(user: Record<string, unknown>): AdminUser {
  return {
    userId: Number(user.userId),
    email: String(user.email),
    name: typeof user.name === "string" ? user.name : undefined,
    status: Number(user.status),
    type: Number(user.type),
    isDel: Number(user.isDel ?? 0),
    receiveEmailCount: Number(user.receiveEmailCount ?? 0),
    sendEmailCount: Number(user.sendEmailCount ?? 0),
    createTime:
      typeof user.createTime === "string" ? user.createTime : undefined,
  };
}

export async function handleRequest(
  request: Request,
  env: GatewayEnv,
): Promise<Response> {
  const url = new URL(request.url),
    path = url.pathname,
    method = request.method,
    limits = capabilities(env.PLATFORM);
  try {
    if (path === "/__app/config" && method === "GET")
      return Response.json(
        { mode: env.APP_MODE === "demo" ? "demo" : "production", ...limits },
        { headers: security },
      );
    assert(
      isSameOriginMutation(method, request.headers.get("origin"), url.origin),
      "跨来源写请求已拒绝。",
      403,
    );
    if (env.ALLOWED_ORIGINS)
      assert(
        env.ALLOWED_ORIGINS.split(",")
          .map((s) => s.trim())
          .includes(url.origin),
        "网站来源未在服务端配置中授权。",
        403,
      );
    if (env.APP_MODE === "demo") {
      if (path === "/__app/appearance" && method === "GET")
        return json({ ...defaultAppearance, version: 0 });
      throw new HttpError(503, "演示环境不连接真实数据。");
    }
    assert(
      env.BACKEND_API_BASE,
      "请先配置 BACKEND_API_BASE。",
      503,
    );
    const scope = env.BACKEND_INSTANCE || env.BACKEND_API_BASE;
    assert(
      scope && env.SESSION_SECRET && /^[a-f0-9]{64}$/i.test(env.SESSION_SECRET),
      "请配置 BACKEND_INSTANCE、SESSION_SECRET（64 位十六进制）。",
      503,
    );
    const upstream = async (
      p: string,
      m = "GET",
      token?: string,
      body?: string,
    ) => {
      const target = `${resolveBackendUrl(env.BACKEND_API_BASE!, p.split("?")[0]!)}${p.includes("?") ? p.slice(p.indexOf("?")) : ""}`;
      const headers = new Headers({ accept: "application/json" });
      if (token) headers.set("authorization", token);
      if (body !== undefined) headers.set("content-type", "application/json");
      const req = new Request(target, {
        method: m,
        headers,
        body,
        redirect: "manual",
        signal: AbortSignal.timeout(60_000),
      });
      return env.MAIL_BACKEND ? env.MAIL_BACKEND.fetch(req) : fetch(req);
    };
    const responseData = async <T>(r: Response): Promise<T> => {
      assert(r.status < 300 || r.status >= 400, "后端重定向已拒绝。", 502);
      let result: { code: number; message?: string; data: T };
      try {
        result = JSON.parse(await boundedText(r.body, 16 * 1024 * 1024));
      } catch (e) {
        if (e instanceof HttpError) throw e;
        throw new HttpError(502, "后端响应无效。");
      }
      const upstreamCode = r.ok ? result.code : r.status;
      // Cloud Mail reports validation failures as business 501 over HTTP 200.
      const errorStatus = r.ok && upstreamCode === 501
        ? 400
        : [400, 401, 403, 404, 409, 413, 429, 503].includes(upstreamCode)
          ? upstreamCode
          : 502;
      assert(
        r.ok && result.code === 200,
        result.message || "后端操作失败。",
        errorStatus,
      );
      return result.data;
    };
    const data = async <T>(
      p: string,
      m = "GET",
      token?: string,
      body?: unknown,
    ): Promise<T> => responseData<T>(await upstream(
      p, m, token, body === undefined ? undefined : JSON.stringify(body),
    ));
    const appearanceView = (value: Appearance) => ({
      ...value,
      image: value.image ? `/__app/images/background?v=${value.version}` : undefined,
    });
    const profileView = (value: Profile, id: string) => ({
      ...value,
      avatar: value.avatar
        ? `/__app/images/avatar/${id}?v=${value.version}`
        : undefined,
    });
    const imageResponse = async (p: string, token?: string) => {
      const r = await upstream(p, "GET", token);
      const mime = r.headers.get("content-type")?.split(";")[0];
      if (!r.ok || !["image/png", "image/jpeg", "image/webp"].includes(mime || "")) {
        await responseData(r);
        throw new HttpError(502, "后端图片响应无效。");
      }
      return new Response(r.body, {
        headers: { ...security, "content-type": mime! },
      });
    };
    if (path === "/__app/appearance" && method === "GET") {
      return json(appearanceView(await data<Appearance>("/ui/appearance")));
    }
    if (path === "/__app/images/background" && method === "GET")
      return imageResponse("/ui/images/background");
    const inputText = async () =>
      boundedText(
        request.body,
        path === "/api/email/send"
          ? limits.maxRequestBytes
          : path.startsWith("/__app/profile") || path === "/__app/appearance"
            ? 1_500_000
            : 64 * 1024,
      );
    const input = async (): Promise<Record<string, unknown>> => {
      try {
        const v = JSON.parse(await inputText());
        assert(
          v && typeof v === "object" && !Array.isArray(v),
          "请求格式无效。",
        );
        return v;
      } catch (e) {
        if (e instanceof HttpError) throw e;
        throw new HttpError(400, "请求不是有效 JSON。");
      }
    };
    if (path === "/api/login" && method === "POST") {
      const body = await input();
      const result = await data<{ token: string }>(
        "/login",
        "POST",
        undefined,
        body,
      );
      assert(typeof result?.token === "string", "后端未返回有效会话。", 502);
      const user = await data<SessionUser>(
        "/my/loginUserInfo",
        "GET",
        result.token,
      );
      const ticket = await seal(
        {
          token: result.token,
          userId: String(user.userId),
          scope,
          expires: Date.now() + 7 * 86400_000,
        },
        env.SESSION_SECRET,
      );
      return json(null, 200, "登录成功。", {
        "set-cookie": sessionCookie(ticket),
      });
    }
    const sealed = readSessionCookie(request.headers.get("cookie"));
    const ticket = sealed ? await unseal(sealed, env.SESSION_SECRET) : null;
    if (path === "/api/logout" && method === "DELETE") {
      try {
        if (ticket?.scope === scope) await data("/logout", "DELETE", ticket.token);
      } catch {
        /* upstream expiry cannot keep this app logged in */
      }
      return json(null, 200, "已退出。", {
        "set-cookie": clearSessionCookie(),
      });
    }
    assert(ticket && ticket.scope === scope, "登录已失效，请重新登录。", 401);
    const token = ticket.token;
    const user = await data<SessionUser>("/my/loginUserInfo", "GET", token);
    assert(String(user.userId) === ticket.userId, "会话身份不匹配。", 401);
    if (path === "/api/my/loginUserInfo" && method === "GET") {
      const profile = profileView(await data<Profile>("/ui/profile", "GET", token), ticket.userId);
      return json({
        ...user,
        name: profile.nickname,
        avatar: profile.avatar,
      });
    }
    if (path === "/__app/profile") {
      if (method === "GET")
        return json(profileView(await data<Profile>("/ui/profile", "GET", token), ticket.userId));
      assert(method === "PUT", "请求方法不支持。", 405);
      const body = await input();
      assert(
        typeof body.nickname === "string" &&
          body.nickname.trim().length >= 1 &&
          body.nickname.trim().length <= 30,
        "昵称需要 1–30 个字符。",
      );
      const value = {
        nickname: body.nickname.trim(),
        version: body.version,
        ...(body.avatar === undefined ? {} : { avatar: body.avatar === null ? null : imageData(body.avatar, true) }),
      };
      return json(profileView(await data<Profile>("/ui/profile", "PUT", token, value), ticket.userId));
    }
    if (path === `/__app/images/avatar/${ticket.userId}` && method === "GET")
      return imageResponse("/ui/images/avatar", token);
    if (path === "/__app/appearance") {
      allow(user, "setting:set");
      assert(method === "PUT", "请求方法不支持。", 405);
      const body = await input();
      const value = appearanceData(body);
      const patch = {
        ...value,
        version: body.version,
        ...(body.image === undefined ? {} : { image: body.image === null ? null : imageData(body.image) }),
      };
      return json(appearanceView(await data<Appearance>("/ui/appearance", "PUT", token, patch)));
    }
    const targetUser = async (id: unknown, email: unknown) => {
      allow(user, "user:query");
      const userId = numericId(id);
      assert(
        typeof email === "string" && email.length < 255,
        "请指定用户邮箱。",
      );
      // Upstream filters by prefix (and LIKE wildcards), so an exact user may be on a later page.
      for (let num = 1; num <= 20; num++) {
        const result = await data<{
          list: Record<string, unknown>[];
          total: number;
        }>(
          "/user/list" + query({ num, size: 50, status: -1, email }),
          "GET",
          token,
        );
        const target = result.list.find(
          (x) =>
            Number(x.userId) === userId &&
            String(x.email).toLowerCase() === email.toLowerCase(),
        );
        if (target) return safeUser(target);
        if (result.list.length < 50 || num * 50 >= result.total)
          throw new HttpError(404, "目标用户不存在。");
      }
      throw new HttpError(
        503,
        "后端用户查询结果过多，无法确认目标用户，请检查邮箱或稍后重试。",
      );
    };
    if (path === "/__app/admin/roles" && method === "GET") {
      allow(user, "user:add");
      return json(await data("/role/selectUse", "GET", token));
    }
    if (path === "/__app/admin/users" && method === "POST") {
      allow(user, "user:add");
      const body = await input();
      assert(
        typeof body.email === "string" &&
          /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email),
        "请输入完整邮箱。",
      );
      const roles = await data<Array<{ roleId: number }>>(
        "/role/selectUse",
        "GET",
        token,
      );
      assert(
        body.type === undefined || roles.some((r) => r.roleId === body.type),
        "角色无效。",
      );
      await data("/user/add", "POST", token, {
        email: body.email.trim(),
        password: password(body.password),
        ...(body.type === undefined ? {} : { type: body.type }),
      });
      return json(null);
    }
    const action = path.match(
      /^\/__app\/admin\/users\/(\d+)(?:\/(status|password))?$/,
    );
    if (action) {
      const op = action[2];
      assert(
        (op && method === "PUT") || (!op && method === "DELETE"),
        "请求方法不支持。",
        405,
      );
      allow(
        user,
        op === "status"
          ? "user:set-status"
          : op === "password"
            ? "user:set-pwd"
            : "user:delete",
      );
      if (!op) allow(user, "user:set-status");
      const body = await input(),
        target = await targetUser(action[1], body.email),
        id = String(target.userId);
      if (op !== "password")
        assert(
          id !== ticket.userId && target.type !== 0,
          "不能停用或删除当前管理员及根管理员。",
          403,
        );

      if (op === "status") {
        assert(body.status === 0 || body.status === 1, "账号状态无效。");
        await data("/user/setStatus", "PUT", token, {
          userId: target.userId,
          status: body.status,
        });
        return json(null);
      }
      if (op === "password") {
        await data("/user/setPwd", "PUT", token, {
          userId: target.userId,
          password: password(body.password),
        });
        return json(null);
      }
      assert(
        body.confirmEmail === target.email,
        "请输入完整邮箱确认永久删除。",
      );
      await data("/user/setStatus", "PUT", token, {
        userId: target.userId,
        status: 1,
      });
      try {
        await data("/user/delete" + query({ userIds: id }), "DELETE", token);
      } catch (e) {
        if (e instanceof HttpError && e.status === 401) throw e;
        throw new HttpError(
          502,
          "用户已停用，永久删除未完成。请刷新列表后重试。",
        );
      }
      return json(null);
    }
    const mailPath = path.match(
      /^\/__app\/admin\/mail(?:\/(\d+)(?:\/files\/(\d+))?)?$/,
    );
    const ownFile = path.match(/^\/__app\/files\/(\d+)\/(\d+)$/);
    let attachment: { key?: string; filename?: string } | undefined;
    if (mailPath) {
      allow(user, "all-email:query");
      assert(method === "GET", "请求方法不支持。", 405);
      const selected = url.searchParams.get("userId");
      const target = selected
        ? await targetUser(selected, url.searchParams.get("email"))
        : null;
      const id = mailPath[1] ? numericId(mailPath[1]) : null;
      const result = await data<{ list: AdminMail[] }>(
        "/allEmail/list" +
          query({
            size: id ? 1 : 30,
            emailId: id ? id + 1 : url.searchParams.get("cursor"),
            timeSort: 0,
            type: url.searchParams.get("type") || "all",
            full: 1,
            userEmail: target?.email,
            subject: id ? undefined : url.searchParams.get("subject"),
          }),
        "GET",
        token,
      );
      const filtered = result.list.filter(
        (item) =>
          !target ||
          (item.userId === target.userId &&
            item.userEmail?.toLowerCase() === target.email.toLowerCase()),
      );
      if (!id)
        return json({
          list: filtered.map(({ content, text, attList, ...rest }) => rest),
          nextCursor:
            result.list.length === 30 ? result.list.at(-1)?.emailId : null,
        });
      const mail = filtered.find((m) => m.emailId === id);
      assert(mail, "邮件不存在或不属于所选用户。", 404);
      if (!mailPath[2])
        return json({
          ...mail,
          attList: mail.attList?.map(({ key, ...rest }) => rest),
        });
      attachment = mail.attList?.find((a) => a.attId === Number(mailPath[2]));
    } else if (ownFile) {
      assert(method === "GET", "请求方法不支持。", 405);
      const files = await data<
        Array<{ attId: number; key: string; filename: string }>
      >("/email/attList" + query({ emailId: ownFile[1] }), "GET", token);
      attachment = files.find((a) => a.attId === Number(ownFile[2]));
    }
    if (ownFile || mailPath?.[2]) {
      assert(attachment?.key, "附件不存在。", 404);
      const key = attachment.key;
      assert(
        key.length <= 512 &&
          /^[A-Za-z0-9._/-]+$/.test(key) &&
          !key.includes("..") &&
          !key.includes("//") &&
          !key.startsWith("/"),
        "附件路径无效。",
        404,
      );
      const r = await upstream(`/oss/${key}`);
      assert(r.ok, "附件暂不可用。", 502);
      const name = (attachment.filename || "attachment")
          .replace(/[\u0000-\u001f\u007f"/\\]/g, "_")
          .slice(0, 180),
        fallback = name.replace(/[^\x20-\x7e]/g, "_");
      const mime = r.headers.get("content-type")?.split(";")[0];
      const headers = new Headers(security);
      headers.set(
        "content-type",
        mime &&
          !["text/html", "image/svg+xml", "application/xhtml+xml"].includes(
            mime,
          )
          ? mime
          : "application/octet-stream",
      );
      headers.set(
        "content-disposition",
        `attachment; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}`,
      );
      return new Response(r.body, { headers });
    }
    const upstreamPath = getUpstreamPath(path, method);
    assert(upstreamPath, "接口不存在。", 404);
    if (upstreamPath === "/user/list") {
      allow(user, "user:query");
      const result = await data<{
        list: Record<string, unknown>[];
        total: number;
      }>(upstreamPath + url.search, "GET", token);
      return json({ list: result.list.map(safeUser), total: result.total });
    }
    if (upstreamPath === "/setting/query") {
      allow(user, "setting:query");
      return json(
        createSafeSettingsPatch(await data(upstreamPath, "GET", token)),
      );
    }
    if (upstreamPath === "/setting/set") {
      allow(user, "setting:set");
      await data(
        upstreamPath,
        method,
        token,
        createSafeSettingsPatch(await input()),
      );
      return json(null);
    }
    const permission: Record<string, string> = {
      "/analysis/echarts": "analysis:query",
      "/allEmail/list": "all-email:query",
    };
    if (permission[upstreamPath]) allow(user, permission[upstreamPath]!);
    let body: string | undefined;
    if (!["GET", "HEAD"].includes(method)) {
      body = await inputText();
      if (upstreamPath === "/email/send") {
        let value: { attachments?: Array<{ content: string }> };
        try {
          value = JSON.parse(body);
        } catch {
          throw new HttpError(400, "邮件格式无效。");
        }
        assert(
          Array.isArray(value.attachments ?? []) &&
            (value.attachments?.length ?? 0) <= 10,
          "每封邮件最多 10 个附件。",
        );
        let size = 0;
        for (const a of value.attachments ?? []) {
          assert(
            typeof a.content === "string" &&
              /^[A-Za-z0-9+/]*={0,2}$/.test(a.content),
            "附件编码无效。",
          );
          size +=
            (a.content.length * 3) / 4 -
            (a.content.endsWith("==") ? 2 : a.content.endsWith("=") ? 1 : 0);
        }
        assert(
          size <= limits.maxAttachmentBytes,
          "附件总大小超过当前部署平台上限。",
          413,
        );
      }
    }
    return json(await responseData(await upstream(upstreamPath + url.search, method, token, body)));
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 503;
    if (!(e instanceof HttpError))
      console.error(
        JSON.stringify({
          event: "gateway_unavailable",
          path,
          errorType: e instanceof Error ? e.name : "unknown",
        }),
      );
    return json(
      null,
      status,
      e instanceof HttpError
        ? e.message
        : "服务暂不可用，请检查邮件后端及环境配置。",
      status === 401 ? { "set-cookie": clearSessionCookie() } : {},
    );
  }
}
