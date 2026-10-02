export interface Ticket {
  token: string;
  userId: string;
  scope: string;
  expires: number;
}
const encode = (bytes: Uint8Array) =>
  btoa(Array.from(bytes, (c) => String.fromCharCode(c)).join(""))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
const decode = (text: string) =>
  Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), (c) =>
    c.charCodeAt(0),
  );
async function key(secret: string) {
  if (!/^[a-fA-F0-9]{64}$/.test(secret))
    throw new Error(
      "SESSION_SECRET must be 32 random bytes encoded as 64 hex characters",
    );
  return crypto.subtle.importKey(
    "raw",
    Uint8Array.from(secret.match(/../g)!, (s) => parseInt(s, 16)),
    "AES-GCM",
    false,
    ["encrypt", "decrypt"],
  );
}
export async function seal(ticket: Ticket, secret: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const result = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    await key(secret),
    new TextEncoder().encode(JSON.stringify(ticket)),
  );
  const value = `${encode(iv)}.${encode(new Uint8Array(result))}`;
  if (value.length > 3800) throw new Error("Session is too large");
  return value;
}
export async function unseal(
  value: string,
  secret: string,
): Promise<Ticket | null> {
  try {
    const [iv, body] = value.split(".");
    if (!iv || !body) return null;
    const result = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: decode(iv) },
      await key(secret),
      decode(body),
    );
    const data = JSON.parse(new TextDecoder().decode(result)) as Ticket;
    if (
      typeof data.token !== "string" ||
      typeof data.userId !== "string" ||
      typeof data.scope !== "string" ||
      !data.token ||
      !/^[1-9]\d*$/.test(data.userId) ||
      !(data.expires > Date.now())
    )
      return null;
    return data;
  } catch {
    return null;
  }
}
