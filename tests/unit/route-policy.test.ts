import { describe, expect, it } from 'vitest';

describe('Worker API gateway policy', () => {
  it('allows only explicit method/path pairs and strips the /api prefix', async () => {
    const policy = await import('../../worker/route-policy');
    expect(policy.getUpstreamPath('/api/email/list', 'GET')).toBe('/email/list');
    expect(policy.getUpstreamPath('/api/email/send', 'POST')).toBe('/email/send');
    expect(policy.getUpstreamPath('/api/email/send', 'GET')).toBeNull();
    expect(policy.getUpstreamPath('/api/init', 'POST')).toBeNull();
    expect(policy.getUpstreamPath('/api/email/list/extra', 'GET')).toBeNull();
    expect(policy.getUpstreamPath('/api/public/genToken', 'POST')).toBeNull();
    expect(policy.getUpstreamPath('/api/user/delete', 'DELETE')).toBeNull();
    expect(policy.getUpstreamPath('/api/role/set', 'PUT')).toBeNull();
  });

  it('validates the backend origin and constrains mutation requests to this origin', async () => {
    const policy = await import('../../worker/route-policy');
    expect(policy.resolveBackendUrl('https://mail.example/api', '/email/list')).toBe('https://mail.example/api/email/list');
    expect(() => policy.resolveBackendUrl('http://mail.example/api', '/email/list')).toThrow(/https/i);
    expect(policy.isSameOriginMutation('POST', 'https://ui.example', 'https://ui.example')).toBe(true);
    expect(policy.isSameOriginMutation('DELETE', 'https://ui.example', 'https://evil.example')).toBe(false);
    expect(policy.sessionCookie('private.jwt')).toMatch(/Secure; HttpOnly; SameSite=Strict/);
    expect(policy.readSessionCookie('__Host-cloud_mail_session=private.jwt; theme=dark')).toBe('private.jwt');
    expect(policy.withoutLoginToken({ code: 0, data: { token: 'secret' } })).toEqual({ code: 0, data: null });
  });
});
