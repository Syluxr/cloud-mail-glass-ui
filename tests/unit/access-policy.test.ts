import { describe, expect, it } from 'vitest';

describe('login routing is driven by backend permissions', () => {
  it('sends the authoritative super-admin permission to the console', async () => {
    const policy = await import('../../src/features/auth/access-policy');
    expect(policy.resolvePostLoginPath({ permKeys: ['*'] })).toBe('/admin');
  });

  it('recognizes admins with scoped console permissions', async () => {
    const policy = await import('../../src/features/auth/access-policy');
    expect(policy.resolvePostLoginPath({ permKeys: ['user:query'] })).toBe('/admin');
    expect(policy.canOpenAdmin({ permKeys: ['analysis:query'] })).toBe(true);
  });

  it('does not grant admin access from a user-controlled type field', async () => {
    const policy = await import('../../src/features/auth/access-policy');
    expect(policy.resolvePostLoginPath({ type: 0, role: { name: 'admin' }, permKeys: [] })).toBe('/mail/inbox');
    expect(policy.canAccessAdminSection({ permKeys: ['user:query'] }, 'settings')).toBe(false);
  });
});
