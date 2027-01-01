import { sql, type Transaction } from 'kysely';

import { db } from '#lib/db/index.ts';
import type { DB } from '#lib/db/schema.d.ts';

const WAIT_MS = 10_000;
const RETRY_MS = 100;

/** Another import of the same user took too long to wait for. */
export class ImportBusyError extends Error {
  constructor() {
    super('Another import is still running');
    this.name = 'ImportBusyError';
  }
}

/*
 * Runs `save` in a transaction, one at a time for each user. Two tabs could
 * otherwise both find a flight missing, and both store it. The lock ends with
 * the transaction. Whoever has to wait gives their connection back meanwhile,
 * as the others would run out of them.
 */
export const withImportLock = async <Result>(
  userId: string,
  save: (trx: Transaction<DB>) => Promise<Result>,
): Promise<Result> => {
  const giveUpAt = Date.now() + WAIT_MS;
  for (;;) {
    const saved = await db.transaction().execute(async (trx) => {
      const { rows } = await sql<{ isMine: boolean }>`
        select pg_try_advisory_xact_lock(
          hashtextextended(${`flight-import:${userId}`}, 0)
        ) as is_mine`.execute(trx);
      return rows[0]?.isMine ? { result: await save(trx) } : null;
    });
    if (saved) return saved.result;
    if (Date.now() >= giveUpAt) throw new ImportBusyError();
    await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
  }
};
