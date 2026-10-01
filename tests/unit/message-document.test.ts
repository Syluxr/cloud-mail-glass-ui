// @vitest-environment jsdom
import { expect, it } from "vitest";
import { safeMessageDocument } from "../../src/features/mail/safe-html";

it("preserves plain text as text, including angle brackets and line breaks", () => {
  const result = safeMessageDocument(
    undefined,
    "a < b\n<script>alert(1)</script>",
  );
  const doc = new DOMParser().parseFromString(result, "text/html");
  expect(doc.body.textContent).toBe("a < b\n<script>alert(1)</script>");
  expect(doc.body.querySelector("script")).toBeNull();
});

it("prefers HTML while sanitizing active content", () => {
  const result = safeMessageDocument(
    "<p>Hello</p><script>bad()</script>",
    "fallback",
  );
  const doc = new DOMParser().parseFromString(result, "text/html");
  expect(doc.body.textContent).toContain("Hello");
  expect(doc.body.textContent).not.toContain("fallback");
  expect(doc.body.querySelector("script")).toBeNull();
});
