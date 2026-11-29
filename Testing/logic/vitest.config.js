// Settings for the logic tests. You normally never need to touch this file.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    // Lets us write describe, it and expect without importing them.
    globals: true,
    include: ['unit/**/*.test.js', 'workflow/**/*.test.js'],
  },
});
