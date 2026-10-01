// @vitest-environment node
import {
  createServer,
  request as nodeRequest,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { createClient } from "@libsql/client";
import { SqlStore } from "../../server/store";
import { afterEach, describe, expect, it, vi } from "vitest";

const core = vi.hoisted(() => ({ handleRequest: vi.fn() }));
vi.mock("../../server/gateway", () => core);
import handler, { config } from "../../api/gateway";

const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
  vi.unstubAllEnvs();
  for (const cleanup of cleanups.splice(0)) await cleanup();
});

async function serve(
  observe?: (req: IncomingMessage, res: ServerResponse) => void,
) {
  const server = createServer((req, res) => {
    observe?.(req, res);
    void handler(req as VercelRequest, res as VercelResponse).catch(() =>
      res.destroy(),
    );
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  cleanups.push(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  });
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

describe("native Vercel Node adapter", () => {
  it("restores rewrite path and forwards remaining query, headers and platform", async () => {
    vi.stubEnv("VERCEL", "1");
    core.handleRequest.mockImplementation(
      async (request: Request, env: { PLATFORM: string }) => {
        const url = new URL(request.url);
        return Response.json({
          pathname: url.pathname,
          query: [...url.searchParams],
          protocol: url.protocol,
          cookie: request.headers.get("cookie"),
          platform: env.PLATFORM,
        });
      },
    );
    const base = await serve();
    const response = await fetch(
      `${base}/api/gateway?__route=__app/admin/mail&userId=2&email=user%40example.com`,
      { headers: { cookie: "test=session" } },
    );
    expect(await response.json()).toEqual({
      pathname: "/__app/admin/mail",
      query: [
        ["userId", "2"],
        ["email", "user@example.com"],
      ],
      protocol: "https:",
      cookie: "test=session",
      platform: "vercel",
    });
  });

  it("streams a chunked POST body intact with body parser disabled", async () => {
    expect(config.api.bodyParser).toBe(false);
    core.handleRequest.mockImplementation(async (request: Request) =>
      Response.json({
        method: request.method,
        body: await request.text(),
        contentType: request.headers.get("content-type"),
      }),
    );
    const base = await serve();
    const text = await new Promise<string>((resolve, reject) => {
      const request = nodeRequest(
        `${base}/api/gateway?__route=api/email/send`,
        { method: "POST", headers: { "content-type": "application/json" } },
        (response) => {
          let body = "";
          response.setEncoding("utf8");
          response.on("data", (chunk) => {
            body += chunk;
          });
          response.on("end", () => resolve(body));
          response.on("error", reject);
        },
      );
      request.on("error", reject);
      request.write('{"subject":"中文');
      request.write('标题","attachments":');
      request.end("[]}");
    });
    expect(JSON.parse(text)).toEqual({
      method: "POST",
      body: '{"subject":"中文标题","attachments":[]}',
      contentType: "application/json",
    });
  });

  it("delivers the first response chunk before completion and respects Node backpressure", async () => {
    let release!: () => void;
    const finish = new Promise<void>((resolve) => {
      release = resolve;
    });
    let writeBackpressure = 0;
    let maxCloseListeners = 0;
    core.handleRequest.mockImplementation(
      async () =>
        new Response(
          new ReadableStream<Uint8Array>({
            async start(controller) {
              controller.enqueue(new TextEncoder().encode("first\n"));
              await finish;
              for (let i = 0; i < 64; i++)
                controller.enqueue(new Uint8Array(64 * 1024).fill(120));
              controller.close();
            },
          }),
          {
            status: 206,
            headers: {
              "content-type": "application/octet-stream",
              "x-stream": "yes",
            },
          },
        ),
    );
    const base = await serve((_req, res) => {
      const original = res.write.bind(res);
      res.write = ((...args: Parameters<ServerResponse["write"]>) => {
        const ready = original(...args);
        if (!ready) writeBackpressure++;
        maxCloseListeners = Math.max(
          maxCloseListeners,
          res.listenerCount("close"),
        );
        return ready;
      }) as ServerResponse["write"];
    });
    const response = await fetch(`${base}/api/gateway?__route=__app/files/2/3`);
    expect(response.status).toBe(206);
    expect(response.headers.get("x-stream")).toBe("yes");
    const reader = response.body!.getReader();
    try {
      const first = await reader.read();
      expect(new TextDecoder().decode(first.value)).toBe("first\n");
      release();
      let received = first.value!.byteLength;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        received += value.byteLength;
      }
      expect(received).toBe(6 + 64 * 64 * 1024);
      expect(writeBackpressure).toBeGreaterThan(0);
      expect(maxCloseListeners).toBeLessThanOrEqual(2);
    } finally {
      release();
      await reader.cancel();
      reader.releaseLock();
    }
  });

  it("cancels the upstream response stream when the browser disconnects", async () => {
    let cancelled = false;
    core.handleRequest.mockImplementation(
      async () =>
        new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              controller.enqueue(new TextEncoder().encode("initial"));
            },
            cancel() {
              cancelled = true;
            },
          }),
        ),
    );
    const base = await serve();
    const response = await fetch(`${base}/api/gateway?__route=__app/files/2/3`);
    const reader = response.body!.getReader();
    expect(new TextDecoder().decode((await reader.read()).value)).toBe(
      "initial",
    );
    await reader.cancel();
    reader.releaseLock();
    await expect.poll(() => cancelled).toBe(true);
  });

  it("returns a readable 413 from the real gateway when a streamed request exceeds its body limit", async () => {
    vi.stubEnv("VERCEL", "");
    const real = await vi.importActual<typeof import("../../server/gateway")>(
      "../../server/gateway",
    );
    const client = createClient({ url: "file::memory:" });
    await client.executeMultiple(
      readFileSync("migrations/001_app.sql", "utf8"),
    );
    cleanups.push(async () => {
      client.close();
    });
    core.handleRequest.mockImplementation((request: Request) =>
      real.handleRequest(request, {
        APP_MODE: "production",
        PLATFORM: "vercel",
        BACKEND_API_BASE: "https://backend.example/api",
        SESSION_SECRET: "a".repeat(64),
        STORE: new SqlStore(client, "https://backend.example/api"),
        MAIL_BACKEND: {
          fetch: async (upstream) =>
            Response.json({
              code: 200,
              data:
                new URL(upstream.url).pathname === "/api/login"
                  ? { token: "token" }
                  : { userId: 2, email: "user@example.com", permKeys: [] },
            }),
        },
      }),
    );
    const base = await serve();
    const login = await fetch(`${base}/api/gateway?__route=api/login`, {
      method: "POST",
      headers: { origin: base, "content-type": "application/json" },
      body: "{}",
    });
    expect(login.status).toBe(200);
    const cookie = login.headers.get("set-cookie")!.split(";")[0]!;
    const response = await new Promise<{ status: number; body: string }>(
      (resolve, reject) => {
        const request = nodeRequest(
          `${base}/api/gateway?__route=api/email/send`,
          {
            method: "POST",
            headers: {
              origin: base,
              cookie,
              "content-type": "application/json",
            },
            timeout: 2_000,
          },
          (response) => {
            let body = "";
            response.setEncoding("utf8");
            response.on("data", (chunk) => {
              body += chunk;
            });
            response.on("end", () => {
              request.end();
              resolve({ status: response.statusCode!, body });
            });
          },
        );
        request.on("error", reject);
        request.on("timeout", () =>
          request.destroy(
            new Error("Oversized request did not receive a response"),
          ),
        );
        // Keep the chunked request open: rejection must arrive while upload is still in progress.
        request.write(
          JSON.stringify({ content: "x".repeat(4_100_000), attachments: [] }),
        );
      },
    );
    expect(response.status).toBe(413);
    expect(JSON.parse(response.body)).toMatchObject({ code: 413 });
  });
});
