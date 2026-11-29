// Settings for the back end tests. You normally never need to touch this file.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    // Lets us write describe, it and expect without importing them.
    globals: true,
    include: ['unit/**/*.test.js', 'api/**/*.test.js', 'security/**/*.test.js'],
    // Runs before every test file: points the back end at the test database.
    setupFiles: ['./env.js'],
    // Runs once before everything: creates and empties the test database.
    globalSetup: ['./globalSetup.js'],
    // Passwords are hashed on purpose slowly, so give each test some time.
    testTimeout: 30000,
    hookTimeout: 30000,
    // The test files share one database, so run them one after the other.
    fileParallelism: false,
  },
});
