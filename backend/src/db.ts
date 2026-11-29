// A small wrapper around the PostgreSQL connection pool.
import pg from 'pg';
import { databaseUrl } from './config';

// Postgres type 20 is "bigint" (used for on-chain ids). By default it comes back as text.
// The numbers are small in this prototype, so we turn them into normal JavaScript numbers.
const BIGINT_TYPE = 20;
pg.types.setTypeParser(BIGINT_TYPE, (value) => Number(value));

let pool: pg.Pool | null = null;

// The pool is created the first time it is needed, then reused.
export function getPool(): pg.Pool {
  if (!pool) {
    pool = new pg.Pool({ connectionString: databaseUrl(), max: 10 });
  }
  return pool;
}

// Anything that can run a query: the pool itself, or one connection inside a transaction.
export type Db = Pick<pg.Pool, 'query'>;

// Runs one SQL query and returns the rows.
// Pass `db` when the query must run inside a transaction.
export async function query<T extends pg.QueryResultRow = any>(
  text: string,
  params: unknown[] = [],
  db: Db = getPool(),
): Promise<T[]> {
  const result = await db.query<T>(text, params);
  return result.rows;
}

// Runs the work in one transaction. If the work throws, everything is rolled back.
export async function withTransaction<T>(work: (db: Db) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// Closes all connections. Used when the server stops and at the end of the tests.
export async function closePool(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
  }
}
