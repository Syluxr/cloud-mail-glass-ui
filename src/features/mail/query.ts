export type MailFolder = 'inbox' | 'sent';

export interface EmailListInput {
  folder: MailFolder;
  accountId: number;
  allReceive?: boolean;
  cursorId?: number;
  size?: number;
}

export interface EmailListParams {
  accountId: number;
  emailId: number;
  full: 1;
  size: number;
  timeSort: 0;
  type: 0 | 1;
  allReceive?: 0 | 1;
}

export function buildEmailListParams(input: EmailListInput): EmailListParams {
  const accountId = Number(input.accountId);
  if (!Number.isSafeInteger(accountId) || accountId <= 0) {
    throw new Error('A valid account ID is required to load mail.');
  }

  const requestedSize = Number(input.size ?? 30);
  const size = Number.isFinite(requestedSize)
    ? Math.min(50, Math.max(1, Math.trunc(requestedSize)))
    : 30;
  const cursor = Number(input.cursorId ?? 0);
  const params: EmailListParams = {
    accountId,
    emailId: Number.isSafeInteger(cursor) && cursor > 0 ? cursor : 0,
    full: 1,
    size,
    timeSort: 0,
    type: input.folder === 'sent' ? 1 : 0,
  };
  if (input.allReceive !== undefined) params.allReceive = input.allReceive ? 1 : 0;
  return params;
}

export function buildEmailDetailParams(emailId: number, accountId: number, type: 0 | 1) {
  if (!Number.isSafeInteger(emailId) || emailId <= 0) throw new Error('A valid email ID is required.');
  return {
    accountId,
    emailId: emailId - 1,
    full: 1,
    size: 1,
    timeSort: 1,
    type,
  } as const;
}
