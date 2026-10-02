// @vitest-environment node
import { describe, it, expect } from "vitest";
import { appearanceData, imageData } from "../../server/validation";
import { seal, unseal } from "../../server/session";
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
