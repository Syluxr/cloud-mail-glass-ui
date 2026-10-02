import { cloudflare } from '@cloudflare/vite-plugin';
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vite';

export default defineConfig(({ command }) => ({
  plugins: [vue(), cloudflare({
    config: config => command === 'serve'
      ? { services: [], vars: { ...config.vars, ALLOWED_ORIGINS: '' } }
      : undefined,
  })],
  build: {
    sourcemap: false,
  },
}));
