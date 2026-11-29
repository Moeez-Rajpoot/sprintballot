// Settings for the full system tests. You normally never need to touch this file.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    // Lets us write describe, it and expect without importing them.
    globals: true,
    include: ['workflow/**/*.test.js', 'security/**/*.test.js'],
    setupFiles: ['./env.js'],
    // Starts the blockchain, deploys the contract and prepares the database. Stops the blockchain at the end.
    globalSetup: ['./globalSetup.js'],
    // A full journey has many steps, and passwords are hashed slowly on purpose.
    testTimeout: 120000,
    hookTimeout: 120000,
    // All the test files share one blockchain and one database, so they run one after the other.
    fileParallelism: false,
  },
});
