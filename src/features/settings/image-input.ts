export async function readImage(file: File): Promise<HTMLImageElement> {
  if (
    !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
    file.size > 10 * 1024 * 1024
  )
    throw new Error("请选择 10 MiB 以内的 PNG、JPEG 或 WebP 静态图片。");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const text = new TextDecoder("latin1").decode(bytes);
  if (
    (file.type === "image/png" && text.includes("acTL")) ||
    (file.type === "image/webp" && text.includes("ANIM"))
  )
    throw new Error("不支持动态图片。");
  const source = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = source;
    await image.decode();
    if (image.width * image.height > 40_000_000)
      throw new Error("图片像素过大，请先缩小。");
    return image;
  } finally {
    URL.revokeObjectURL(source);
  }
}
export function compressImage(
  image: HTMLImageElement,
  avatar: boolean,
  zoom = 1,
  x = 50,
  y = 50,
) {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d")!;
  if (avatar) {
    canvas.width = canvas.height = 256;
    const size = Math.min(image.width, image.height) / zoom;
    ctx.drawImage(
      image,
      ((image.width - size) * x) / 100,
      ((image.height - size) * y) / 100,
      size,
      size,
      0,
      0,
      256,
      256,
    );
  } else {
    const ratio = Math.min(1, 2560 / Math.max(image.width, image.height));
    canvas.width = Math.round(image.width * ratio);
    canvas.height = Math.round(image.height * ratio);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  }
  const max = avatar ? 128 * 1024 : 1024 * 1024;
  for (let quality = 0.9; quality >= 0.35; quality -= 0.1) {
    const value = canvas.toDataURL("image/jpeg", quality);
    if ((value.split(",")[1]?.length ?? 0) * 0.75 <= max) return value;
  }
  throw new Error("压缩后仍超过大小限制，请选择更简单或更小的图片。");
}
