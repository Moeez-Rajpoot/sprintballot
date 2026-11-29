import { defineConfig } from 'vitest/config';

// API integration tests: real back end, real Postgres (sprintballot_test), real Hardhat node.
export default defineConfig({
  test: {
    include: ['src/api/**/*.test.ts'],
    globalSetup: ['src/helpers/global-stack.ts'],
    testTimeout: 60_000,
    hookTimeout: 180_000,
    fileParallelism: false,
  },
});
