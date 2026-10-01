import { describe, expect, it } from 'vitest';

describe('mail query builder matches the upstream cursor API', () => {
  it('requests newest inbox mail first and caps the upstream page size', async () => {
    const { buildEmailListParams } = await import('../../src/features/mail/query');
    expect(buildEmailListParams({ folder: 'inbox', accountId: 42, allReceive: true, size: 100 })).toEqual({
      accountId: 42,
      allReceive: 1,
      emailId: 0,
      full: 1,
      size: 50,
      timeSort: 0,
      type: 0,
    });
  });

  it('uses the last email id as a descending cursor and maps sent mail to type 1', async () => {
    const { buildEmailListParams } = await import('../../src/features/mail/query');
    expect(buildEmailListParams({ folder: 'sent', accountId: 7, cursorId: 900, size: 25 })).toEqual({
      accountId: 7,
      emailId: 900,
      full: 1,
      size: 25,
      timeSort: 0,
      type: 1,
    });
  });

  it('rejects a missing account and clamps invalid page sizes', async () => {
    const { buildEmailListParams } = await import('../../src/features/mail/query');
    expect(() => buildEmailListParams({ folder: 'inbox', accountId: 0 })).toThrow(/account/i);
    expect(buildEmailListParams({ folder: 'inbox', accountId: 2, size: -4 }).size).toBe(1);
  });
});
