import {
  batchFlights,
  getOutstandingUnknowns,
  getPendingFlights,
  type ImportUnknowns,
  type IndexedFlight,
  type ProcessResult,
} from './model';

import type { CreateFlight } from '#lib/db/types.ts';
import { getErrorText } from '#lib/utils/error.ts';

/** Keeps a request under the server's body size limit. */
const BATCH_SIZE = 50;

export type ImportFailure = {
  index: number;
  message: string;
};

type SendFlights = (flights: CreateFlight[]) => Promise<{
  insertedFlights: number;
  updatedFlights: number;
  attachedPassengers: number;
}>;

type BatchResult = {
  inserted: number;
  updated: number;
  attached: number;
  failures: ImportFailure[];
};

export type ImportResult = BatchResult & {
  /** What still has to be mapped before its flights can be imported. */
  unknowns: ImportUnknowns;
};

const combine = (results: BatchResult[]): BatchResult => ({
  inserted: results.reduce((sum, r) => sum + r.inserted, 0),
  updated: results.reduce((sum, r) => sum + r.updated, 0),
  attached: results.reduce((sum, r) => sum + r.attached, 0),
  failures: results.flatMap((r) => r.failures),
});

export const importErrorMessage = (
  error: unknown,
  fallback = 'Unknown import error',
) => getErrorText(error) || fallback;

/** Halves a refused batch until only the flights at fault are left out. */
const sendBatch = async (
  batch: IndexedFlight[],
  send: SendFlights,
): Promise<BatchResult> => {
  try {
    const stats = await send(batch.map(({ flight }) => flight));
    return {
      inserted: stats.insertedFlights,
      updated: stats.updatedFlights,
      attached: stats.attachedPassengers,
      failures: [],
    };
  } catch (error) {
    if (batch.length === 1) {
      return {
        ...combine([]),
        failures: [
          { index: batch[0]!.index, message: importErrorMessage(error) },
        ],
      };
    }

    // Split along date and route groups where possible, so a retry doesn't
    // separate look-alikes the server only tells apart within one request.
    const half = Math.ceil(batch.length / 2);
    const grouped = batchFlights(batch, half);
    const parts =
      grouped.length > 1 ? grouped : [batch.slice(0, half), batch.slice(half)];
    const results: BatchResult[] = [];
    for (const part of parts) results.push(await sendBatch(part, send));
    return combine(results);
  }
};

/*
 * Sends the flights of a file that are ready to import. Unresolved flights stay
 * pending for review: once the user continues, airlines and aircraft may remain
 * empty, but airports still hold a flight back. `handled` remembers the flights
 * that were stored, so running the same file again sends only the rest.
 */
export const runImport = async (
  { flights, unknowns }: Pick<ProcessResult, 'flights' | 'unknowns'>,
  {
    handled,
    allowUnmappedOptional = false,
    send,
    onprogress,
  }: {
    handled: Set<number>;
    allowUnmappedOptional?: boolean;
    send: SendFlights;
    onprogress?: (done: number, total: number) => void;
  },
): Promise<ImportResult> => {
  const pending = getPendingFlights(flights, unknowns, handled, {
    allowUnknownAirlines: allowUnmappedOptional,
    allowUnknownAircraft: allowUnmappedOptional,
  });

  const results: BatchResult[] = [];
  let done = 0;
  for (const batch of batchFlights(pending, BATCH_SIZE)) {
    const result = await sendBatch(batch, send);
    results.push(result);
    done += batch.length;
    onprogress?.(done, pending.length);
    const failed = new Set(result.failures.map(({ index }) => index));
    for (const { index } of batch) if (!failed.has(index)) handled.add(index);
  }

  return {
    ...combine(results),
    unknowns: getOutstandingUnknowns(unknowns, handled),
  };
};
