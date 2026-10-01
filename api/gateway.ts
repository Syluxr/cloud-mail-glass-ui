import type { VercelRequest, VercelResponse } from "@vercel/node";
import { Readable } from "node:stream";
import { handleRequest } from "../server/gateway.js";
export const config = { api: { bodyParser: false } };
export default async function handler(req: VercelRequest, res: VercelResponse) {
  const protocol = process.env.VERCEL ? "https" : "http";
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers))
    if (value !== undefined)
      headers.set(key, Array.isArray(value) ? value.join(",") : value);
  const hasBody = !["GET", "HEAD"].includes(req.method || "GET");
  const init: RequestInit & { duplex?: "half" } = {
    method: req.method,
    headers,
    ...(hasBody
      ? {
          body: Readable.toWeb(req) as ReadableStream<Uint8Array>,
          duplex: "half" as const,
        }
      : {}),
  };
  const url = new URL(req.url || "/", `${protocol}://${req.headers.host}`);
  // Rewrites retain the original path in a query value, not in trusted proxy headers.
  const original = url.searchParams.get("__route");
  if (original) {
    url.pathname = `/${original}`;
    url.searchParams.delete("__route");
  }
  const response = await handleRequest(new Request(url, init), {
    ...process.env,
    PLATFORM: "vercel",
  });
  res.statusCode = response.status;
  response.headers.forEach((v, k) => res.setHeader(k, v));
  if (!response.body) {
    res.end();
    return;
  }
  res.flushHeaders();
  const reader = response.body.getReader();
  res.on("close", () => {
    void reader.cancel().catch(() => {});
  });
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!res.write(value))
        await new Promise<void>((resolve) => {
          const settled = () => {
            res.off("drain", settled);
            res.off("close", settled);
            resolve();
          };
          res.once("drain", settled);
          res.once("close", settled);
          if (res.destroyed) settled();
        });
      if (res.destroyed) break;
    }
    res.end();
  } catch {
    res.destroy();
  } finally {
    reader.releaseLock();
  }
}
