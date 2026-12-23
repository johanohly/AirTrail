import {
  CamelCasePlugin,
  Kysely,
  PostgresDialect,
  type RawBuilder,
  sql,
} from 'kysely';
import pg from 'pg';

import type { DB } from './schema';

import { DB_URL } from '$app/env/private';

export const pool = new pg.Pool({ connectionString: DB_URL });
// Postgres can close a connection nobody is using, such as when it restarts.
// The pool replaces it, but without a listener the error ends the process.
pool.on('error', (err) => {
  console.error('Lost an idle database connection:', err.message);
});
const dialect = new PostgresDialect({ pool });

export const db = new Kysely<DB>({
  dialect,
  plugins: [new CamelCasePlugin()],
});

export function json<T>(obj: T): RawBuilder<T> {
  return sql`${JSON.stringify(obj)}`;
}
