import { SELF } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';

describe('Cloud Mail Worker', () => {
  it('exposes an explicit demo-mode config to the client without backend credentials', async () => {
    const response = await SELF.fetch('https://cloud-mail.test/__app/config');
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ mode: 'demo', platform:'cloudflare', maxAttachmentBytes:20*1024*1024 });
  });
});
