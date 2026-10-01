export interface Appearance {
  background: "gradient" | "color" | "image";
  color: string;
  surface: "solid" | "transparent" | "frosted";
  opacity: number;
  blur: number;
  image?: string;
  version?: number;
}
export const defaultAppearance: Appearance = {
  background: "gradient",
  color: "#eaf2f7",
  surface: "frosted",
  opacity: 0.88,
  blur: 20,
};
export interface Profile {
  nickname: string;
  avatar?: string;
  version?: number;
}
export interface AdminUser {
  userId: number;
  email: string;
  name?: string;
  status: number;
  type: number;
  isDel?: number;
  receiveEmailCount?: number;
  sendEmailCount?: number;
  createTime?: string;
}
export interface AdminMail {
  emailId: number;
  userId?: number;
  userEmail?: string;
  name?: string;
  sendEmail?: string;
  toEmail?: string;
  subject?: string;
  content?: string;
  text?: string;
  type?: number;
  status?: number;
  createTime?: string;
  attList?: Array<{ attId: number; filename: string; key?: string }>;
}
export const capabilities = (platform = "cloudflare") => ({
  platform,
  maxAttachmentBytes: (platform === "vercel" ? 2.5 : 20) * 1024 * 1024,
  maxRequestBytes: platform === "vercel" ? 4_000_000 : 30 * 1024 * 1024,
});
