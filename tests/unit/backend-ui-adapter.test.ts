// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { handleRequest } from "../../server/gateway";
import { defaultAppearance } from "../../shared/contracts";

function fixture() {
  let revoked = false;
  let unavailable = false;
  let profile = { nickname: "原昵称", version: 0, avatar: undefined as string | undefined };
  let appearance = { ...defaultAppearance, version: 0 };
  const backend = vi.fn(async (request: Request) => {
    const path = new URL(request.url).pathname;
    if (unavailable) throw new Error("backend offline");
    if (revoked && request.headers.has("authorization"))
      return Response.json({ code: 401, message: "身份认证失效" });
    if (path === "/api/login") return Response.json({ code: 200, data: { token: "private.jwt" } });
    if (path === "/api/my/loginUserInfo")
      return Response.json({ code: 200, data: { userId: 2, email: "user@example.com", name: "Original", permKeys: ["*"] } });
    if (path === "/api/logout") { revoked = true; return Response.json({ code: 200, data: null }); }
    if (path === "/api/ui/profile") {
      if (request.method === "PUT") profile = { ...profile, ...await request.json(), version: profile.version + 1 };
      return Response.json({ code: 200, data: profile });
    }
    if (path === "/api/ui/appearance") {
      if (request.method === "PUT") {
        const body = await request.json();
        if (body.version !== appearance.version) return Response.json({ code: 409, message: "请重新加载" }, { status: 409 });
        appearance = { ...body, version: appearance.version + 1 };
      }
      return Response.json({ code: 200, data: appearance });
    }
    if (path === "/api/ui/images/avatar" || path === "/api/ui/images/background")
      return new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "image/png" } });
    return Response.json({ code: 200, data: [] });
  });
  const env = { APP_MODE: "production", BACKEND_API_BASE: "https://backend.example/api", BACKEND_INSTANCE: "mail-production", SESSION_SECRET: "a".repeat(64), MAIL_BACKEND: { fetch: backend } };
  let cookie = "";
  const call = (path: string, method = "GET", body?: unknown) => handleRequest(new Request(`https://ui.example${path}`, {
    method, headers: { cookie, origin: "https://ui.example", "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  }), env);
  const login = async () => {
    const response = await call("/api/login", "POST", { email: "user@example.com", password: "a-long-password" });
    cookie = response.headers.get("set-cookie")?.split(";")[0] ?? "";
    return response;
  };
  return { backend, call, login, cookie: () => cookie, revoke: () => revoked = true, offline: () => unavailable = true };
}

describe("existing Cloud Mail backend adapter without a UI database", () => {
  it("logs in without Turso and protects the upstream token", async () => {
    const f = fixture();
    const response = await f.login();
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ data: null });
    expect(f.cookie()).not.toContain("private.jwt");
    expect((await f.call("/api/email/list")).status).toBe(200);
    expect(f.backend.mock.calls.every(([request]) => new URL(request.url).origin === "https://backend.example")).toBe(true);
  });

  it("maps legacy business 501 to input errors while retaining actual HTTP failures", async () => {
    const f = fixture();
    f.backend.mockResolvedValueOnce(Response.json({ code: 501, message: "输入的邮箱不存在", data: null }));
    const rejected = await f.login();
    expect(rejected.status).toBe(400);
    expect(await rejected.json()).toMatchObject({ code: 400, message: "输入的邮箱不存在", data: null });
    expect(f.cookie()).toBe("");
    f.backend.mockResolvedValueOnce(Response.json({ code: 501, message: "Not implemented" }, { status: 501 }));
    expect((await f.login()).status).toBe(502);
  });

  it("saves profiles through the original backend API and overlays the new UI only", async () => {
    const f = fixture(); await f.login();
    expect((await f.call("/__app/profile", "PUT", { nickname: "新昵称", avatar: null, version: 0 })).status).toBe(200);
    expect((await (await f.call("/__app/profile")).json()).data).toMatchObject({ nickname: "新昵称", version: 1 });
    expect((await (await f.call("/api/my/loginUserInfo")).json()).data.name).toBe("新昵称");
    expect(f.backend.mock.calls.some(([request]) => new URL(request.url).pathname === "/api/ui/profile" && request.method === "PUT")).toBe(true);
    expect(f.backend.mock.calls.every(([request]) => !request.url.includes("setName"))).toBe(true);
  });

  it("reads public appearance and forwards conflict responses", async () => {
    const f = fixture();
    expect((await f.call("/__app/appearance")).status).toBe(200);
    await f.login();
    const body = { ...defaultAppearance, color: "#112233", version: 0 };
    expect((await f.call("/__app/appearance", "PUT", body)).status).toBe(200);
    const conflict = await f.call("/__app/appearance", "PUT", body);
    expect(conflict.status).toBe(409);
    expect((await conflict.json()).message).toBe("请重新加载");
  });

  it("checks avatar ownership and proxies binary image responses", async () => {
    const f = fixture(); await f.login();
    expect((await f.call("/__app/images/avatar/99")).status).toBe(404);
    const avatar = await f.call("/__app/images/avatar/2?v=1");
    expect(avatar.status).toBe(200);
    expect(avatar.headers.get("content-type")).toBe("image/png");
    expect([...new Uint8Array(await avatar.arrayBuffer())]).toEqual([1, 2, 3]);
  });

  it("clears an expired session when upstream sends business 401 over HTTP 200", async () => {
    const f = fixture(); await f.login(); f.revoke();
    const response = await f.call("/api/email/list");
    expect(response.status).toBe(401);
    expect(response.headers.get("set-cookie")).toContain("Max-Age=0");
  });

  it("clears the local cookie even if the upstream logout is unavailable", async () => {
    const f = fixture(); await f.login(); f.offline();
    const response = await f.call("/api/logout", "DELETE");
    expect(response.status).toBe(200);
    expect(response.headers.get("set-cookie")).toContain("Max-Age=0");
  });
});
