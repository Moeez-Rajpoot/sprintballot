import { defineConfig } from 'vitest/config';

// Black-box contract requirement tests.
export default defineConfig({
  test: {
    include: ['src/contract/**/*.test.ts'],
    globalSetup: ['src/helpers/global-node.ts'],
    testTimeout: 60_000,
    hookTimeout: 120_000,
    fileParallelism: false,
  },
});
