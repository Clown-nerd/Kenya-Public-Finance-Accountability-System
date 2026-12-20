import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    setupFiles: ['./apps/api/test/setup.ts'],
    include: ['apps/api/test/**/*.test.ts', 'apps/scrapers/**/*.test.ts'],
  },
});
