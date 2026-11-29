// Settings for the unit tests. You normally never need to touch this file.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const thisFolder = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  // The front end code writes imports like "@/lib/format". This tells the tests where "@" points to.
  resolve: {
    alias: {
      '@': path.resolve(thisFolder, '../../frontend/src'),
    },
    // Make sure React and ethers are loaded only once, from this folder, even though the front end
    // code lives in another folder. Two copies of React would break the component tests.
    dedupe: ['react', 'react-dom', 'ethers'],
  },

  // The front end is set up for Next.js. Here we tell the test tool how to read the page tags (JSX).
  esbuild: {
    jsx: 'automatic',
  },

  test: {
    // A pretend browser, so components can be drawn without opening a real one.
    environment: 'jsdom',
    // Lets us write describe, it and expect without importing them.
    globals: true,
    // Only the unit tests run here. The security tests use a real browser (Playwright) instead.
    include: ['unit/**/*.test.{js,jsx}'],
  },
});
