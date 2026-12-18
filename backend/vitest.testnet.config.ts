import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    setupFiles: ['tests/setup.ts'],
    include: ['tests/e2e/**/*.test.ts'],
    testTimeout: 120_000,
    clearMocks: true,
  },
});
