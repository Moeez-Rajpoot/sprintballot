// Runs once per "npm test": make sure the test database exists, wipe it and apply the migrations.
import './setupEnv';
import pg from 'pg';
import { runMigrations, resetSchemaForTests } from '../src/migrate';
import { closePool } from '../src/db';

// Creates the test database if it is missing (connects to the "postgres" database to do so).
async function ensureDatabase() {
  const url = new URL(process.env.DATABASE_URL!);
  const name = url.pathname.slice(1);
  if (!name.includes('test')) throw new Error(`Refusing to use "${name}" for tests: the name must contain "test"`);
  url.pathname = '/postgres';
  const admin = new pg.Client({ connectionString: url.toString() });
  await admin.connect();
  try {
    const exists = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
    if (exists.rowCount === 0) await admin.query(`CREATE DATABASE "${name.replace(/"/g, '')}"`);
  } finally {
    await admin.end();
  }
}

export default async function setup() {
  await ensureDatabase();
  await resetSchemaForTests();
  await runMigrations();
  await closePool();
}
