// @vitest-environment node
import { readFileSync } from "node:fs";
import { createClient } from "@libsql/client";
import { describe, it, expect } from "vitest";
import { SqlStore } from "../../server/store";
import { appearanceData, imageData } from "../../server/validation";
import { seal, unseal } from "../../server/session";
describe("persistent independent storage", () => {
  it("increments the security revision atomically within only its backend scope", async () => {
    const client = createClient({ url: "file::memory:" });
    await client.executeMultiple(
      readFileSync("migrations/001_app.sql", "utf8"),
    );
    try {
      const a = new SqlStore(client, "backend-a"),
        b = new SqlStore(client, "backend-b");
      expect(await a.revision()).toBe(0);
      expect(await b.revision()).toBe(0);
      const lock = await a.acquire("2");
      expect(await a.revision()).toBe(1);
      expect(await b.revision()).toBe(0);
      await a.release("2", lock.version, false);
      expect(await a.revision()).toBe(1);
      await a.revoke("3");
      expect(await a.revision()).toBe(2);
      expect(await b.revision()).toBe(0);
      await a.put("profile:2", { nickname: "profile-only" }, 0);
      expect(await a.revision()).toBe(2);
      await b.revoke("2");
      expect(await b.revision()).toBe(1);
      expect(await a.revision()).toBe(2);
      expect((await a.access("2")).version).toBe(1);
      expect((await b.access("2")).version).toBe(1);
    } finally {
      client.close();
    }
  });
  it("isolates instances, rejects lost updates, and serializes account operations", async () => {
    const client = createClient({ url: "file::memory:" });
    await client.executeMultiple(
      readFileSync("migrations/001_app.sql", "utf8"),
    );
    try {
      const a = new SqlStore(client, "backend-a"),
        b = new SqlStore(client, "backend-b");
      await a.put("profile:2", { nickname: "test" }, 0);
      expect(await b.get("profile:2")).toBeNull();
      await expect(a.put("profile:2", { nickname: "lost" }, 0)).rejects.toThrow(
        "其他窗口",
      );
      const first = await a.acquire("2");
      expect((await a.access("2")).blocked).toBe(true);
      await expect(a.acquire("2")).rejects.toThrow("另一项操作");
      await a.release("2", first.version, true);
      await a.revoke("2");
      expect((await a.access("2")).blocked).toBe(true);
      await expect(a.release("2", first.version, false)).rejects.toThrow(
        "再次变更",
      );
      const next = await a.acquire("2");
      await a.release("2", next.version, false);
      expect(await a.access("2")).toEqual({ blocked: false, version: 3 });
    } finally {
      client.close();
    }
  });
});
describe("upload and session validation", () => {
  it("rejects scripts, forged image types, and invalid surface settings", () => {
    expect(() => imageData("data:image/svg+xml;base64,PHN2Zz4=")).toThrow();
    expect(() => imageData("data:image/png;base64,PHNjcmlwdD4=")).toThrow();
    expect(() =>
      appearanceData({
        background: "image",
        color: "red;url(x)",
        surface: "solid",
        opacity: 1,
        blur: 0,
      }),
    ).toThrow();
    expect(() =>
      appearanceData({
        background: "color",
        color: "#123456",
        surface: "frosted",
        opacity: 0,
        blur: 99,
      }),
    ).toThrow();
  });
  it("rejects modified, expired or differently encrypted session tickets", async () => {
    const ticket = {
        token: "sensitive",
        userId: "1",
        scope: "test",
        version: 0,
        expires: Date.now() + 60000,
      },
      key = "a".repeat(64);
    const sealed = await seal(ticket, key);
    expect(await unseal(sealed, key)).toEqual(ticket);
    expect(await unseal(sealed, "b".repeat(64))).toBeNull();
    expect(await unseal(sealed.slice(0, -8) + "AAAAAAAA", key)).toBeNull();
    expect(
      await unseal(await seal({ ...ticket, expires: 1 }, key), key),
    ).toBeNull();
  });
});
