// Runs before every test file: point everything at the back end's own test database.
// It is separate from sprintballot_test (used by the integration tests in /tests) so that the two
// test suites can run at the same time without wiping each other's tables.
// Set TEST_DATABASE_URL to use another database (for example sprintballot_test).
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgres://sprintballot@localhost:5433/sprintballot_backend_test';
process.env.JWT_SECRET = 'test-secret';
process.env.FRONTEND_URL = 'http://localhost:3000';
process.env.DEV_WALLET = 'true';
// Tests must never send real emails, even when backend/.env has the Gmail settings.
// An empty value is not replaced by the .env file, so email stays switched off.
process.env.SMTP_HOST = '';
process.env.SMTP_USER = '';
process.env.SMTP_PASS = '';
