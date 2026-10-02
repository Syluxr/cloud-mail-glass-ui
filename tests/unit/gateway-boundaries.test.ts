// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { handleRequest, type GatewayEnv } from "../../server/gateway";
import { defaultAppearance } from "../../shared/contracts";

async function fixture(platform = "cloudflare") {
  const admin = {
    userId: 1,
    email: "root@example.com",
    name: "Root",
    status: 0,
    type: 0,
    permKeys: ["*"],
  };
  const user = {
    userId: 2,
    email: "user@example.com",
    name: "User",
    status: 0,
    type: 2,
    permKeys: [],
  };
  let failLogout = false;
  let prefixCollisions = false;
  let sequence = 0;
  const sessions = new Map<string, typeof admin>();
  let savedAppearance = { ...defaultAppearance, version: 0 };
  const backend = vi.fn(async (request: Request): Promise<Response> => {
    const url = new URL(request.url);
    let value: unknown = null;
    if (url.pathname === "/api/login") {
      const input = await request.clone().json();
      const account = input.email === admin.email ? admin : user;
      if (account.status === 1) return Response.json({ code: 403, message: "账号已停用" });
      const token = `backend-session-${++sequence}`;
      sessions.set(token, account);
      value = {
        token,
      };
    } else if (url.pathname === "/api/ui/appearance" && request.method === "GET") {
      value = savedAppearance;
    } else if (url.pathname === "/api/my/loginUserInfo") {
      value = sessions.get(request.headers.get("authorization") || "");
      if (!value) return Response.json({ code: 401, message: "会话已被后端撤销" });
    } else if (url.pathname === "/api/ui/appearance" && request.method === "PUT") {
      const body = await request.clone().json();
      if (body.version !== savedAppearance.version) return Response.json({ code: 409, message: "其他窗口已修改" }, { status: 409 });
      savedAppearance = { ...body, version: body.version + 1 };
      value = savedAppearance;
    } else if (url.pathname === "/api/user/list") {
      const num = Number(url.searchParams.get("num"));
      value =
        prefixCollisions && num === 1
          ? {
              list: Array.from({ length: 50 }, (_, i) => ({
                ...user,
                userId: i + 10,
                email: `user@example.com.${i}`,
              })),
              total: 51,
            }
          : { list: [user], total: prefixCollisions ? 51 : 1 };
    } else if (url.pathname === "/api/user/setStatus") {
      user.status = (await request.clone().json()).status;
      if (user.status === 1) for (const [token, account] of sessions) if (account.userId === 2) sessions.delete(token);
    } else if (url.pathname === "/api/user/setPwd") {
      for (const [token, account] of sessions) if (account.userId === 2) sessions.delete(token);
    } else if (url.pathname === "/api/logout" && failLogout) {
      throw new Error("simulated upstream outage");
    } else if (url.pathname === "/api/logout") {
      sessions.delete(request.headers.get("authorization") || "");
    } else if (url.pathname === "/api/allEmail/list") {
      value = {
        list: [
          { emailId: 20, userId: 2, userEmail: user.email, subject: "Owned" },
          {
            emailId: 19,
            userId: 12,
            userEmail: `${user.email}.other`,
            subject: "Collision",
          },
        ],
      };
    } else if (url.pathname === "/api/role/selectUse") {
      value = [{ roleId: 2 }];
    }
    return Response.json({ code: 200, data: value });
  });
  const env: GatewayEnv = {
    APP_MODE: "production",
    PLATFORM: platform,
    BACKEND_INSTANCE: "backend-test",
    BACKEND_API_BASE: "https://backend.example/api",
    SESSION_SECRET: "a".repeat(64),
    MAIL_BACKEND: { fetch: backend },
  };
  const call = (path: string, cookie = "", method = "GET", body?: unknown) =>
    handleRequest(
      new Request(`https://ui.example${path}`, {
        method,
        headers: {
          cookie,
          origin: "https://ui.example",
          "content-type": "application/json",
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
      env,
    );
  const login = async (asAdmin = false) => {
    const response = await call("/api/login", "", "POST", {
      email: asAdmin ? admin.email : user.email,
      password: "long-password",
    });
    expect(response.status).toBe(200);
    return response.headers.get("set-cookie")!.split(";")[0]!;
  };
  return {
    call,
    login,
    backend,
    collisions: () => {
      prefixCollisions = true;
    },
    failLogout: () => {
      failLogout = true;
    },
  };
}

describe("gateway persistence and operation boundaries", () => {
  it("publishes the saved appearance to ordinary users and rejects a stale administrator edit", async () => {
    const f = await fixture();
    const userCookie = await f.login();
    const adminCookie = await f.login(true);
    const appearance = {
      ...defaultAppearance,
      background: "color",
      color: "#112233",
      surface: "transparent",
      version: 0,
    };
    expect(
      (await f.call("/__app/appearance", userCookie, "PUT", appearance)).status,
    ).toBe(403);
    expect(
      (await f.call("/__app/appearance", adminCookie, "PUT", appearance))
        .status,
    ).toBe(200);
    expect(
      (
        await f.call("/__app/appearance", adminCookie, "PUT", {
          ...appearance,
          color: "#ffffff",
        })
      ).status,
    ).toBe(409);
    const saved = await (await f.call("/__app/appearance")).json();
    expect(saved.data).toMatchObject({
      color: "#112233",
      surface: "transparent",
      version: 1,
    });
  });

  it("disabling and restoring a real target invalidates both existing sessions permanently", async () => {
    const f = await fixture();
    const first = await f.login();
    const second = await f.login();
    const adminCookie = await f.login(true);
    expect(
      (
        await f.call("/__app/admin/users/2/status", adminCookie, "PUT", {
          email: "user@example.com",
          status: 1,
        })
      ).status,
    ).toBe(200);
    for (const cookie of [first, second])
      expect((await f.call("/api/email/list", cookie)).status).toBe(401);
    const blockedLogin = await f.call("/api/login", "", "POST", {
      email: "user@example.com",
      password: "long-password",
    });
    expect(blockedLogin.status).toBe(403);
    expect(
      (
        await f.call("/__app/admin/users/2/status", adminCookie, "PUT", {
          email: "user@example.com",
          status: 0,
        })
      ).status,
    ).toBe(200);
    expect((await f.call("/api/email/list", await f.login())).status).toBe(200);
    for (const cookie of [first, second])
      expect((await f.call("/api/email/list", cookie)).status).toBe(401);
  });

  it("changing a password invalidates prior sessions but permits a new session", async () => {
    const f = await fixture();
    const prior = await f.login();
    const adminCookie = await f.login(true);
    expect(
      (
        await f.call("/__app/admin/users/2/password", adminCookie, "PUT", {
          email: "user@example.com",
          password: "new-password-123",
        })
      ).status,
    ).toBe(200);
    expect((await f.call("/api/email/list", prior)).status).toBe(401);
    expect((await f.call("/api/email/list", await f.login())).status).toBe(200);
    const passwordCall = f.backend.mock.calls.find(
      ([r]) => new URL(r.url).pathname === "/api/user/setPwd",
    )!;
    expect(await passwordCall[0].json()).toEqual({
      userId: 2,
      password: "new-password-123",
    });
  });

  it("rejects a cookie when the backend revokes a minted token before identity verification", async () => {
    const f = await fixture();
    const adminCookie = await f.login(true);
    let release!: () => void;
    let notifyStarted!: () => void;
    const started = new Promise<void>((resolve) => {
      notifyStarted = resolve;
    });
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const original = f.backend.getMockImplementation()!;
    f.backend.mockImplementation(async (request) => {
      if (new URL(request.url).pathname === "/api/login") {
        const response = await original(request);
        notifyStarted();
        await gate;
        return response;
      }
      return original(request);
    });
    const loginInProgress = f.call("/api/login", "", "POST", {
      email: "user@example.com",
      password: "old-password-123",
    });
    await started;
    try {
      expect(
        (
          await f.call("/__app/admin/users/2/password", adminCookie, "PUT", {
            email: "user@example.com",
            password: "new-password-123",
          })
        ).status,
      ).toBe(200);
    } finally {
      release();
    }
    const response = await loginInProgress;
    expect(response.status).toBe(401);
    expect(response.headers.get("set-cookie")).toContain("Max-Age=0");
  });

  it("clears the local cookie when upstream logout fails without claiming upstream revocation", async () => {
    const f = await fixture();
    const cookie = await f.login();
    f.failLogout();
    const response = await f.call("/api/logout", cookie, "DELETE");
    expect(response.status).toBe(200);
    expect(response.headers.get("set-cookie")).toContain("Max-Age=0");
    expect((await f.call("/api/email/list", cookie)).status).toBe(200);
  });

  it("requires an exact deletion confirmation before changing account state", async () => {
    const f = await fixture();
    const cookie = await f.login(true);
    const response = await f.call("/__app/admin/users/2", cookie, "DELETE", {
      email: "user@example.com",
      confirmEmail: "user",
    });
    expect(response.status).toBe(400);
    expect(
      f.backend.mock.calls.some(([r]) =>
        ["/api/user/setStatus", "/api/user/delete"].includes(
          new URL(r.url).pathname,
        ),
      ),
    ).toBe(false);
  });

  it("rejects an unlisted role and a weak password before creating a user", async () => {
    const f = await fixture();
    const cookie = await f.login(true);
    expect(
      (
        await f.call("/__app/admin/users", cookie, "POST", {
          email: "new@example.com",
          type: 99,
          password: "secure-password-123",
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await f.call("/__app/admin/users", cookie, "POST", {
          email: "new@example.com",
          type: 2,
          password: "short",
        })
      ).status,
    ).toBe(400);
    expect(
      f.backend.mock.calls.some(
        ([r]) => new URL(r.url).pathname === "/api/user/add",
      ),
    ).toBe(false);
  });

  it("finds an exact user beyond the first prefix-search page and excludes collided mailboxes", async () => {
    const f = await fixture();
    const cookie = await f.login(true);
    f.collisions();
    const response = await f.call(
      "/__app/admin/mail?userId=2&email=user%40example.com",
      cookie,
    );
    expect(response.status).toBe(200);
    expect(
      (await response.json()).data.list.map(
        (row: { emailId: number }) => row.emailId,
      ),
    ).toEqual([20]);
    const pages = f.backend.mock.calls
      .filter(([r]) => new URL(r.url).pathname === "/api/user/list")
      .map(([r]) => new URL(r.url).searchParams.get("num"));
    expect(pages).toContain("2");
  });
});

describe("deployment request-size boundaries", () => {
  it("rejects an attachment just over Vercel raw limit before sending, while Cloudflare accepts it", async () => {
    const content = Buffer.alloc(2.5 * 1024 * 1024 + 1).toString("base64");
    const body = { subject: "Large attachment", attachments: [{ content }] };
    const vercel = await fixture("vercel");
    expect(
      (await vercel.call("/api/email/send", await vercel.login(), "POST", body))
        .status,
    ).toBe(413);
    expect(
      vercel.backend.mock.calls.some(
        ([r]) => new URL(r.url).pathname === "/api/email/send",
      ),
    ).toBe(false);
    const cloudflare = await fixture("cloudflare");
    expect(
      (
        await cloudflare.call(
          "/api/email/send",
          await cloudflare.login(),
          "POST",
          body,
        )
      ).status,
    ).toBe(200);
  });

  it("rejects an oversized JSON request even when there are no attachments", async () => {
    const f = await fixture("vercel");
    expect(
      (
        await f.call("/api/email/send", await f.login(), "POST", {
          content: "x".repeat(4_000_000),
          attachments: [],
        })
      ).status,
    ).toBe(413);
    expect(
      f.backend.mock.calls.some(
        ([r]) => new URL(r.url).pathname === "/api/email/send",
      ),
    ).toBe(false);
  });

  it("accepts an attachment exactly at Vercel raw limit", async () => {
    const f = await fixture("vercel");
    const content = Buffer.alloc(2.5 * 1024 * 1024).toString("base64");
    expect(
      (
        await f.call("/api/email/send", await f.login(), "POST", {
          attachments: [{ content }],
        })
      ).status,
    ).toBe(200);
  });
});
