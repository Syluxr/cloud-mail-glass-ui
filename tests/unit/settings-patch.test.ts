import { describe, expect, it } from 'vitest';

describe('settings save payload is a small explicit allowlist', () => {
  it('keeps only safe operational toggles and ignores credentials or visual settings', async () => {
    const { createSafeSettingsPatch } = await import('../../src/features/settings/safe-patch');
    expect(createSafeSettingsPatch({
      send: 0,
      receive: 1,
      resendTokens: { 'mail.example': 'masked-secret' },
      s3SecretKey: 'masked-secret',
      title: 'unexpected visual setting',
    })).toEqual({ send: 0, receive: 1 });
  });

  it('accepts known automatic refresh intervals and drops invalid values', async () => {
    const { createSafeSettingsPatch } = await import('../../src/features/settings/safe-patch');
    expect(createSafeSettingsPatch({ autoRefresh: 15, register: 0 })).toEqual({ autoRefresh: 15, register: 0 });
    expect(createSafeSettingsPatch({ autoRefresh: 2, register: 'yes' })).toEqual({});
  });
});
