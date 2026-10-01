import { reactive } from "vue";
import type { AppMode, SessionUser } from "../features/auth/types";
import { getData, requestData } from "./api";

interface RuntimeConfig {
  mode: "demo" | "production";
  platform: string;
  maxAttachmentBytes: number;
  maxRequestBytes: number;
}

export const session = reactive({
  mode: "loading" as AppMode,
  user: null as SessionUser | null,
  ready: false,
  error: "",
  platform: "cloudflare",
  maxAttachmentBytes: 20 * 1024 * 1024,
  maxRequestBytes: 30 * 1024 * 1024,
});

let bootstrapPromise: Promise<void> | undefined;

export function bootstrapSession(force = false): Promise<void> {
  if (!bootstrapPromise || force) {
    bootstrapPromise = (async () => {
      try {
        const config = await fetch("/__app/config", {
          credentials: "same-origin",
          cache: "no-store",
        });
        if (!config.ok) throw new Error("无法读取应用运行模式。");
        const runtime = (await config.json()) as RuntimeConfig;
        const { mode } = runtime;
        Object.assign(session, {
          platform: runtime.platform,
          maxAttachmentBytes: runtime.maxAttachmentBytes,
          maxRequestBytes: runtime.maxRequestBytes,
        });
        session.mode = mode;
        session.error = "";

        if (mode === "production") {
          try {
            session.user = await getData<SessionUser>("/my/loginUserInfo");
          } catch (error) {
            session.user = null;
            if (
              error instanceof Error &&
              "status" in error &&
              Number(error.status) !== 401
            ) {
              session.error = error.message;
            }
          }
        }
      } catch (error) {
        session.mode = "offline";
        session.user = null;
        session.error =
          error instanceof Error ? error.message : "无法连接到应用。";
      } finally {
        session.ready = true;
      }
    })();
  }
  return bootstrapPromise;
}

export async function signIn(
  email: string,
  password: string,
): Promise<SessionUser> {
  await requestData<null>("/api/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  const user = await getData<SessionUser>("/my/loginUserInfo");
  session.user = user;
  session.error = "";
  return user;
}

export function enterDemo(kind: "user" | "admin"): SessionUser {
  const user: SessionUser =
    kind === "admin"
      ? {
          userId: "demo-admin",
          email: "admin@cloudmail.demo",
          name: "体验管理员",
          permKeys: ["*"],
        }
      : {
          userId: "demo-user",
          email: "alex@cloudmail.demo",
          name: "Alex Morgan",
          permKeys: [],
        };
  session.user = user;
  return user;
}

export async function signOut(): Promise<void> {
  if (session.mode === "production") {
    try {
      await requestData<null>("/api/logout", { method: "DELETE" });
    } catch {
      // The local cookie is cleared on an upstream 401 as well; a fresh login is still safe.
    }
  }
  session.user = null;
  bootstrapPromise = undefined;
}
