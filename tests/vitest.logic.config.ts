import { defineConfig } from 'vitest/config';
import fs from 'node:fs';
import path from 'node:path';

// Logic requirement tests. They import the built package (logic/dist) like the back end does.
// If dist is not built yet, fall back to the TypeScript source so the tests can still run.
const dist = path.resolve(__dirname, '..', 'logic', 'dist', 'index.mjs');
const src = path.resolve(__dirname, '..', 'logic', 'src', 'index.ts');

export default defineConfig({
  resolve: { alias: { '@sprintballot/logic': fs.existsSync(dist) ? dist : src } },
  test: { include: ['src/logic/**/*.test.ts'] },
});
