// Settings for the smart contract tests. You normally never need to touch this file.
//
// The tests run on Hardhat's own pretend blockchain, which lives inside the test program.
// It is fast, free, and starts empty every time, and we can move the clock forward whenever we like.

const path = require('node:path');
require('@nomicfoundation/hardhat-ethers');
require('@nomicfoundation/hardhat-chai-matchers');

module.exports = {
  // The same compiler settings as the real project (contracts/hardhat.config.ts).
  solidity: {
    version: '0.8.24',
    settings: { optimizer: { enabled: true, runs: 200 } },
  },
  paths: {
    // Hardhat only compiles files that are inside its project, so the project is the whole repository folder.
    root: path.resolve(__dirname, '../..'),
    // We test the REAL contract of the project, not a copy.
    sources: path.resolve(__dirname, '../../contracts/contracts'),
    // The compiled files and the cache stay inside the Testing folder, so the real project is left clean.
    cache: path.resolve(__dirname, 'cache'),
    artifacts: path.resolve(__dirname, 'artifacts'),
  },
};
