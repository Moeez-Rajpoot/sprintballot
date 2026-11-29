// Fixed locations in the repository, so every test finds the same files.
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

export const REPO = path.resolve(here, '..', '..', '..');
export const CONTRACTS_DIR = path.join(REPO, 'contracts');
export const BACKEND_DIR = path.join(REPO, 'backend');
export const FIXTURES_DIR = path.join(REPO, 'shared', 'fixtures');
// SPRINTBALLOT_ARTIFACT lets the mutation check point the tests at a deliberately broken contract.
export const ARTIFACT_FILE = process.env.SPRINTBALLOT_ARTIFACT
  ?? path.join(CONTRACTS_DIR, 'artifacts', 'contracts', 'BacklogGovernance.sol', 'BacklogGovernance.json');

// Read one JSON fixture from shared/fixtures.
export function loadFixture<T = any>(name: string): T {
  return JSON.parse(fs.readFileSync(path.join(FIXTURES_DIR, `${name}.json`), 'utf8')) as T;
}
