export interface Account {
  accountId: number;
  email: string;
  name?: string;
  avatar?: string;
  allReceive?: number;
  isTop?: number;
}

export interface MailRole {
  roleId?: number;
  name?: string;
  sendType?: string;
  sendCount?: number;
}

export interface SessionUser {
  avatar?: string;
  userId: number | string;
  email: string;
  name?: string;
  sendCount?: number;
  type?: number;
  account?: Account | Account[];
  role?: MailRole;
  permKeys: string[];
}

export type AppMode = 'loading' | 'demo' | 'production' | 'offline';
