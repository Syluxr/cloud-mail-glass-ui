import { cloudflareTest } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: './wrangler.jsonc' },
      miniflare: {
        bindings: { APP_MODE: 'demo', ALLOWED_ORIGINS: '' },
        serviceBindings: {
          MAIL_BACKEND: async () => Response.json({ code: 503, message: 'Demo has no backend' }, { status: 503 }),
        },
      },
    }),
  ],
  test: {
    include: ['tests/worker/**/*.test.ts'],
    testTimeout: 20_000,
  },
});
