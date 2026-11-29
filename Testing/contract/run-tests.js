// Runs the contract tests.
//   node run-tests.js            runs all the tests (unit, workflow and security)
//   node run-tests.js unit       runs only the tests in the "unit" folder
// It is used by the "npm run test..." commands, so you do not need to call it yourself.

const fs = require('node:fs');
const { spawnSync } = require('node:child_process');

const wanted = process.argv[2];
const folders = wanted ? [wanted] : ['unit', 'workflow', 'security'];

// Collect every "*.test.js" file of the folders.
const files = [];
for (const folder of folders) {
  for (const name of fs.readdirSync(folder).sort()) {
    if (name.endsWith('.test.js')) {
      files.push(`${folder}/${name}`);
    }
  }
}

const result = spawnSync('npx', ['hardhat', 'test', ...files], { stdio: 'inherit', shell: true });
process.exit(result.status === null ? 1 : result.status);
