// Settings for the back end tests. This file is loaded before anything else.
//
// IMPORTANT: the tests use their OWN database called "sprintballot_test", never the demo database.
// The tests wipe this test database at the start of every run.

export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL || 'postgres://sprintballot:sprintballot@localhost:5433/sprintballot_test';

process.env.DATABASE_URL = TEST_DATABASE_URL;

// A made-up secret used to sign login tokens during the tests.
export const TEST_JWT_SECRET = 'secret-used-only-in-the-tests';
process.env.JWT_SECRET = TEST_JWT_SECRET;

process.env.NODE_ENV = 'test';
process.env.FRONTEND_URL = 'http://localhost:3000';

// No email settings: so no real email is ever sent. The "emails" are saved in the dev mailbox table instead,
// and the tests read the verification codes and invitation links from there.
process.env.SMTP_HOST = '';
process.env.SMTP_USER = '';
process.env.SMTP_PASS = '';
