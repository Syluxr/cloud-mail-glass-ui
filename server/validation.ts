import { imageSize } from "image-size";
import type { Appearance } from "../shared/contracts.js";
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export function assert(
  condition: unknown,
  message: string,
  status = 400,
): asserts condition {
  if (!condition) throw new HttpError(status, message);
}
export function imageData(value: unknown, avatar = false): string | undefined {
  if (value === null || value === undefined || value === "") return undefined;
  assert(
    typeof value === "string" && value.length <= (avatar ? 180_000 : 1_400_000),
    "图片超过大小限制。",
  );
  const match = value.match(
    /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/,
  );
  assert(match, "仅支持 PNG、JPEG、WebP 静态图片。");
  let bytes: Uint8Array;
  try {
    bytes = Uint8Array.from(atob(match[2]!), (c) => c.charCodeAt(0));
  } catch {
    throw new HttpError(400, "无效图片。");
  }
  assert(
    bytes.length <= (avatar ? 128 * 1024 : 1024 * 1024),
    "图片超过大小限制。",
  );
  try {
    const info = imageSize(bytes);
    assert(
      (info.type === "jpg" ? "jpeg" : info.type) === match[1],
      "图片类型与内容不符。",
    );
    const limit = avatar ? 256 : 2560;
    assert(
      info.width > 0 &&
        info.height > 0 &&
        info.width <= limit &&
        info.height <= limit,
      "图片尺寸超过限制。",
    );
    const view = new DataView(bytes.buffer);
    if (info.type === "png") {
      for (let i = 8; i + 12 <= bytes.length;) {
        const name = String.fromCharCode(...bytes.slice(i + 4, i + 8));
        assert(name !== "acTL", "不支持动态图片。");
        const size = view.getUint32(i);
        assert(i + 12 + size <= bytes.length, "图片已损坏。");
        i += 12 + size;
      }
    }
    if (info.type === "webp") {
      for (let i = 12; i + 8 <= bytes.length;) {
        const name = String.fromCharCode(...bytes.slice(i, i + 4));
        assert(name !== "ANIM" && name !== "ANMF", "不支持动态图片。");
        const size = view.getUint32(i + 4, true);
        assert(i + 8 + size <= bytes.length, "图片已损坏。");
        i += 8 + size + (size % 2);
      }
    }
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError(400, "无法读取图片。");
  }
  return value;
}
export function appearanceData(data: Record<string, unknown>): Appearance {
  assert(
    ["gradient", "color", "image"].includes(String(data.background)),
    "背景类型无效。",
  );
  assert(
    ["solid", "transparent", "frosted"].includes(String(data.surface)),
    "卡片样式无效。",
  );
  assert(
    typeof data.color === "string" && /^#[a-f0-9]{6}$/i.test(data.color),
    "颜色无效。",
  );
  assert(
    typeof data.opacity === "number" &&
      data.opacity >= 0.2 &&
      data.opacity <= 1,
    "透明度应在 20% 到 100% 之间。",
  );
  assert(
    typeof data.blur === "number" && data.blur >= 0 && data.blur <= 40,
    "模糊程度应在 0 到 40 之间。",
  );
  return {
    background: data.background as Appearance["background"],
    color: data.color,
    surface: data.surface as Appearance["surface"],
    opacity: data.opacity,
    blur: data.blur,
  };
}
export function password(value: unknown): string {
  assert(
    typeof value === "string" && value.length >= 12 && value.length <= 128,
    "密码需要 12–128 位。",
  );
  return value;
}
export function numericId(value: unknown): number {
  const n = Number(value);
  assert(Number.isSafeInteger(n) && n > 0, "用户或邮件 ID 无效。");
  return n;
}
