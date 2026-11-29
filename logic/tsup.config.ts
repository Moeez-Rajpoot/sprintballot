import { defineConfig } from 'tsup';

// Build both CommonJS (dist/index.js) and ESM (dist/index.mjs) plus type declarations.
export default defineConfig({
  entry: ['src/index.ts'],
  format: ['cjs', 'esm'],
  dts: true,
  clean: true,
  sourcemap: true,
  target: 'es2020',
  outExtension: ({ format }) => ({ js: format === 'esm' ? '.mjs' : '.js' }),
});
