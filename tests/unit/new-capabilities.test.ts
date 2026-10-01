// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { handleRequest } from '../../worker/index';

describe('deployment capabilities', () => {
  it('advertises the Cloudflare attachment limit without credentials', async () => {
    const response = await handleRequest(new Request('https://ui.example/__app/config'), { APP_MODE: 'demo' });
    expect(await response.json()).toMatchObject({ mode: 'demo', platform: 'cloudflare', maxAttachmentBytes: 20 * 1024 * 1024 });
  });
});
