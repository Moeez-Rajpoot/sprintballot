// Turns the output of one test stage into a small summary file: docs/results/<name>.json
// Usage: node scripts/parse-log.mjs <name> <level> <label> <exit-code>
// It reads docs/results/<name>.log (always) and docs/results/<name>.raw.json (when the stage wrote one).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = path.join(root, 'docs', 'results');
const [name, level, label, exitCode] = process.argv.slice(2);
if (!name) { console.error('usage: parse-log.mjs <name> <level> <label> <exit-code>'); process.exit(2); }

const strip = (text) => text.replace(/\u001b\[[0-9;]*m/g, '');
const read = (file) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '');
const log = strip(read(path.join(dir, `${name}.log`)));

const summary = { name, level, label, exitCode: Number(exitCode ?? 0), passed: 0, failed: 0, skipped: 0, total: 0, tests: [], coverage: null, finishedAt: new Date().toISOString() };

// 1. Vitest JSON (our own levels) or Playwright JSON.
const rawText = read(path.join(dir, `${name}.raw.json`));
if (rawText) {
  const raw = JSON.parse(rawText);
  if (raw.testResults) {
    // Vitest / Jest style
    for (const file of raw.testResults) {
      for (const t of file.assertionResults ?? []) {
        summary.tests.push({ title: t.fullName ?? t.title, status: t.status === 'passed' ? 'passed' : t.status === 'failed' ? 'failed' : 'skipped', message: (t.failureMessages ?? []).join('\n').slice(0, 600) });
      }
    }
  } else if (raw.suites) {
    // Playwright style
    const walk = (suite, prefix) => {
      const here = suite.title && !suite.file ? [...prefix, suite.title] : prefix;
      for (const spec of suite.specs ?? []) {
        const result = spec.tests?.[0]?.results?.slice(-1)[0];
        const status = spec.ok ? 'passed' : result?.status === 'skipped' ? 'skipped' : 'failed';
        summary.tests.push({ title: [...here, spec.title].join(' > '), status, message: (result?.error?.message ?? '').replace(/\u001b\[[0-9;]*m/g, '').slice(0, 600) });
      }
      for (const child of suite.suites ?? []) walk(child, here);
    };
    for (const suite of raw.suites) walk(suite, []);
  }
  for (const t of summary.tests) summary[t.status === 'passed' ? 'passed' : t.status === 'failed' ? 'failed' : 'skipped'] += 1;
} else {
  // 2. Plain text output of Vitest ("Tests  1 failed | 11 passed (12)") or Mocha/Hardhat ("12 passing").
  const vitest = log.match(/^\s*Tests\s+(.*)$/m);
  if (vitest) {
    const grab = (word) => Number((vitest[1].match(new RegExp(`(\\d+) ${word}`)) ?? [0, 0])[1]);
    summary.passed = grab('passed'); summary.failed = grab('failed'); summary.skipped = grab('skipped') + grab('todo');
  } else {
    const grab = (word) => Number((log.match(new RegExp(`^\\s*(\\d+) ${word}`, 'm')) ?? [0, 0])[1]);
    summary.passed = grab('passing'); summary.failed = grab('failing'); summary.skipped = grab('pending');
  }
}
summary.total = summary.passed + summary.failed + summary.skipped;

// 3. Coverage table: the "All files" row has statements, branches, functions, lines.
const cov = log.match(/All files\s*\|\s*([\d.]+)\s*\|\s*([\d.]+)\s*\|\s*([\d.]+)\s*\|\s*([\d.]+)/);
if (cov) summary.coverage = { statements: Number(cov[1]), branches: Number(cov[2]), functions: Number(cov[3]), lines: Number(cov[4]) };

// A stage that crashed before running any test still counts as a failure.
if (summary.exitCode !== 0 && summary.failed === 0 && summary.total === 0) {
  summary.failed = 1; summary.total = 1;
  summary.tests.push({ title: `${label} did not run to the end (exit code ${summary.exitCode})`, status: 'failed', message: log.split('\n').slice(-15).join('\n') });
}

fs.writeFileSync(path.join(dir, `${name}.json`), JSON.stringify(summary, null, 2) + '\n');
console.log(`${label}: ${summary.passed} passed, ${summary.failed} failed, ${summary.skipped} skipped${summary.coverage ? `, statements ${summary.coverage.statements}%` : ''}`);
