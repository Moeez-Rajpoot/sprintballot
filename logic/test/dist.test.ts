// Smoke test of the built package (run "npm run build" first). Skipped when dist is missing.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import fixture from '../../shared/fixtures/ecommerce.json';

const dist = resolve(__dirname, '../dist');
const built = existsSync(resolve(dist, 'index.js')) && existsSync(resolve(dist, 'index.mjs'));
const input = { items: fixture.items, votes: fixture.votes, capacity: fixture.capacity };

describe.skipIf(!built)('built package', () => {
  it('works when loaded as CommonJS', () => {
    const lib = createRequire(import.meta.url)(resolve(dist, 'index.js'));
    expect(lib.selectSprint(input).selected.map((s: { itemId: string }) => s.itemId)).toEqual(fixture.expectedSprintBuildOrder);
    expect(typeof lib.tallyBallots).toBe('function');
  });
  it('works when loaded as an ES module', () => {
    // A small separate Node program loads the file, the same way a real user of the package would.
    // (Importing it inside the test tool fails when the folder name has a space, like "MSC Project".)
    const program =
      `const lib = await import(${JSON.stringify(pathToFileURL(resolve(dist, 'index.mjs')).href)});` +
      `console.log(JSON.stringify({ total: lib.selectSprint(${JSON.stringify(input)}).totalPoints, names: Object.keys(lib).sort() }));`;
    const output = execFileSync(process.execPath, ['--input-type=module', '-e', program], { encoding: 'utf8' });
    const result = JSON.parse(output);
    expect(result.total).toBe(fixture.expectedTotalPoints);
    expect(result.names).toEqual(['rankItems', 'selectSprint', 'tallyBallots', 'validateDependencies', 'votesFromContractCounts']);
  });
});
