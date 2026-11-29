// Runs ONCE before all the back end tests.
// It makes sure the test database exists, empties it, and creates the tables (the migrations).

import pg from 'pg';
import { TEST_DATABASE_URL } from './env.js';
import { closePool } from '../../backend/src/db';
import { runMigrations } from '../../backend/src/migrate';

export default async function setup() {
  const url = new URL(TEST_DATABASE_URL);
  const databaseName = url.pathname.replace('/', '');

  // Safety: we are going to wipe this database, so its name must say that it is for testing.
  if (!databaseName.includes('test')) {
    throw new Error(`Refusing to wipe "${databaseName}". The test database name must contain "test".`);
  }

  // 1. Create the test database if it does not exist yet (we connect to the "postgres" database to do that).
  const adminUrl = new URL(TEST_DATABASE_URL);
  adminUrl.pathname = '/postgres';
  const admin = new pg.Client({ connectionString: adminUrl.toString() });
  await admin.connect();
  const found = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [databaseName]);
  if (found.rowCount === 0) {
    await admin.query(`CREATE DATABASE "${databaseName}"`);
  }
  await admin.end();

  // 2. Wipe everything inside it, so every run starts from zero.
  const client = new pg.Client({ connectionString: TEST_DATABASE_URL });
  await client.connect();
  await client.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await client.end();

  // 3. Create the tables.
  await runMigrations();
  await closePool();
}
