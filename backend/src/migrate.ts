// Applies the SQL files in the /migrations folder, in order. Each file runs only once.
// The names of the files that were already applied are kept in the table "schema_migrations".
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { closePool, getPool } from './db';

const thisFolder = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_FOLDER = path.resolve(thisFolder, '../migrations');

// Runs every migration that has not run yet. Returns the names of the files that were applied now.
export async function runMigrations(): Promise<string[]> {
  const pool = getPool();

  // The table that remembers which files were applied.
  await pool.query(
    'CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())',
  );

  const alreadyApplied = await pool.query('SELECT name FROM schema_migrations');
  const appliedNames = alreadyApplied.rows.map((row) => row.name);

  // The files are named 001_..., 002_... so sorting them by name gives the right order.
  const sqlFiles = readdirSync(MIGRATIONS_FOLDER)
    .filter((fileName) => fileName.endsWith('.sql'))
    .sort();

  const appliedNow: string[] = [];

  for (const fileName of sqlFiles) {
    if (appliedNames.includes(fileName)) {
      continue; // this one ran before
    }

    // Each file runs in its own transaction: if it fails, nothing of it is kept.
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const sql = readFileSync(path.join(MIGRATIONS_FOLDER, fileName), 'utf8');
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [fileName]);
      await client.query('COMMIT');
      appliedNow.push(fileName);
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  return appliedNow;
}

// Only used by the tests: deletes every table. It refuses to touch a database whose name does not contain "test".
export async function resetSchemaForTests(): Promise<void> {
  const pool = getPool();

  const result = await pool.query('SELECT current_database() AS name');
  const databaseName = result.rows[0].name as string;
  if (!databaseName.includes('test')) {
    throw new Error(`Refusing to reset database "${databaseName}": not a test database`);
  }

  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
}

// When this file is started directly (npm run migrate), run the migrations and print the result.
const startedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (startedDirectly) {
  runMigrations()
    .then((applied) => {
      if (applied.length > 0) {
        console.log(`Applied: ${applied.join(', ')}`);
      } else {
        console.log('Database is up to date');
      }
    })
    .catch((err) => {
      console.error('Migration failed:', err.message);
      process.exitCode = 1;
    })
    .finally(closePool);
}
