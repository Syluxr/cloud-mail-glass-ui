export interface ApiEnvelope<T> {
  code?: number;
  message?: string;
  data: T;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code?: number;

  constructor(message: string, status: number, code?: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

export async function requestData<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  const hasBody = init.body !== undefined && init.body !== null;
  if (
    hasBody &&
    !headers.has("content-type") &&
    !(init.body instanceof FormData)
  ) {
    headers.set("content-type", "application/json");
  }

  const response = await fetch(
    path.startsWith("/api/") || path.startsWith("/__app/")
      ? path
      : `/api${path}`,
    {
      ...init,
      headers,
      credentials: "same-origin",
      cache: "no-store",
    },
  );
  let envelope: ApiEnvelope<T> | null = null;
  try {
    envelope = (await response.json()) as ApiEnvelope<T>;
  } catch {
    if (response.ok)
      throw new ApiError("服务器返回了无法读取的响应。", response.status);
  }

  if (!response.ok) {
    if (response.status === 401 && !path.endsWith("/login"))
      window.dispatchEvent(new Event("session-expired"));
    throw new ApiError(
      envelope?.message || `请求失败（${response.status}）`,
      response.status,
      envelope?.code,
    );
  }
  if (
    !envelope ||
    (typeof envelope.code === "number" && envelope.code !== 200)
  ) {
    if (envelope?.code === 401)
      window.dispatchEvent(new Event("session-expired"));
    throw new ApiError(
      envelope?.message || "请求未成功。",
      response.status,
      envelope?.code,
    );
  }
  return envelope.data;
}

export const getData = <T>(path: string, query?: object) => {
  const url = new URL(
    path.startsWith("/api/") || path.startsWith("/__app/")
      ? path
      : `/api${path}`,
    window.location.origin,
  );
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined) url.searchParams.set(key, String(value));
  }
  return requestData<T>(`${url.pathname}${url.search}`);
};

export const sendJson = <T>(
  path: string,
  method: "POST" | "PUT" | "DELETE",
  body?: unknown,
) =>
  requestData<T>(path, {
    method,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
