import { describe, expect, it } from 'vitest';
import { isUnread } from '../../src/features/mail/mail-state';

describe('upstream mail read status', () => {
  it('treats status 0 as unread and status 1 as read', () => {
    expect(isUnread(0)).toBe(true);
    expect(isUnread('0')).toBe(true);
    expect(isUnread(1)).toBe(false);
    expect(isUnread('1')).toBe(false);
    expect(isUnread(undefined)).toBe(false);
  });
});
