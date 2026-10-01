import { reactive } from "vue";
import { defaultAppearance } from "../../shared/contracts";
import type {
  Appearance,
  Profile,
  AdminUser,
  AdminMail,
} from "../../shared/contracts";
import { requestData } from "./api";
import { session } from "./session";
export const appearance = reactive({
  saved: { ...defaultAppearance } as Appearance,
  preview: null as Appearance | null,
});
const demoKey = "cloud-mail-demo-v2";
export const demoUsers = reactive<AdminUser[]>([
  {
    userId: 18,
    email: "maya@northstar.studio",
    name: "Maya Chen",
    type: 2,
    status: 0,
    receiveEmailCount: 141,
    sendEmailCount: 31,
  },
  {
    userId: 17,
    email: "jordan@fieldwork.co",
    name: "Jordan Lee",
    type: 2,
    status: 0,
    receiveEmailCount: 96,
    sendEmailCount: 17,
  },
  {
    userId: 16,
    email: "sam@copperandpine.com",
    name: "Sam Rivera",
    type: 3,
    status: 0,
    receiveEmailCount: 220,
    sendEmailCount: 53,
  },
  {
    userId: 15,
    email: "hello@sunroom.design",
    name: "Taylor Kim",
    type: 2,
    status: 0,
    receiveEmailCount: 63,
    sendEmailCount: 9,
  },
]);
export const demoMails: AdminMail[] = demoUsers.map((u, i) => ({
  emailId: 500 - i,
  userId: u.userId,
  userEmail: u.email,
  sendEmail: "team@example.com",
  toEmail: u.email,
  subject: [
    "The spring collection is ready for your review",
    "Notes from our studio session",
    "Updated estimate attached",
    "A quiet moment to catch up",
  ][i],
  content:
    "<p>你好，</p><p>这是一封用于预览用户邮件管理的示例邮件。</p><p>所有操作均为本地演示。</p>",
  type: 0,
  status: 0,
  createTime: "2026-09-29 10:20",
  attList: [],
}));
function demoRead<T>(key: string, fallback: T): T {
  try {
    return (
      JSON.parse(localStorage.getItem(`${demoKey}:${key}`) || "null") ??
      fallback
    );
  } catch {
    return fallback;
  }
}
function demoWrite(key: string, value: unknown) {
  localStorage.setItem(`${demoKey}:${key}`, JSON.stringify(value));
}
export async function loadProfile(): Promise<Profile> {
  const fallback = { nickname: session.user?.name || "邮箱用户", version: 0 };
  const value: Profile =
    session.mode === "demo"
      ? demoRead<Profile>(`profile:${session.user?.userId}`, fallback)
      : await requestData<Profile>("/__app/profile");
  if (session.user) {
    session.user.name = value.nickname;
    session.user.avatar = value.avatar;
  }
  return value;
}
export async function saveProfile(value: Profile): Promise<Profile> {
  let saved: Profile;
  if (session.mode === "demo") {
    saved = { ...value, version: (value.version ?? 0) + 1 };
    demoWrite(`profile:${session.user?.userId}`, saved);
  } else
    saved = await requestData<Profile>("/__app/profile", {
      method: "PUT",
      body: JSON.stringify({
        ...value,
        avatar: value.avatar?.startsWith("data:")
          ? value.avatar
          : value.avatar
            ? undefined
            : null,
      }),
    });
  if (session.user) {
    session.user.name = saved.nickname;
    session.user.avatar = saved.avatar;
  }
  return saved;
}
export async function refreshAppearance() {
  try {
    appearance.saved =
      session.mode === "demo"
        ? demoRead("appearance", { ...defaultAppearance, version: 0 })
        : await requestData<Appearance>("/__app/appearance");
  } catch {
    /* last known appearance, or defaults on first load */
  }
}
export async function saveAppearance(value: Appearance) {
  let saved: Appearance;
  if (session.mode === "demo") {
    saved = { ...value, version: (appearance.saved.version ?? 0) + 1 };
    demoWrite("appearance", saved);
  } else
    saved = await requestData<Appearance>("/__app/appearance", {
      method: "PUT",
      body: JSON.stringify({
        ...value,
        image: value.image?.startsWith("data:")
          ? value.image
          : value.image
            ? undefined
            : null,
      }),
    });
  appearance.saved = saved;
  appearance.preview = null;
  return saved;
}
export function applyAppearance(value: Appearance) {
  const root = document.documentElement;
  const gradient =
    "linear-gradient(126deg,#eff5fb 1%,#edf4f8 48%,#e9f4f1 100%)";
  const image =
    value.image &&
    (value.image.startsWith("/__app/images/") ||
      value.image.startsWith("data:image/"))
      ? value.image
      : "";
  root.style.setProperty(
    "--site-background",
    value.background === "image" && image
      ? `linear-gradient(rgba(240,245,250,.25),rgba(240,245,250,.25)),url("${image}")`
      : value.background === "color"
        ? value.color
        : gradient,
  );
  root.style.setProperty(
    "--site-panel",
    `rgba(255,255,255,${value.surface === "solid" ? 1 : value.opacity})`,
  );
  root.style.setProperty(
    "--site-blur",
    `${value.surface === "frosted" ? value.blur : 0}px`,
  );
  root.dataset.appearance = "custom";
}
