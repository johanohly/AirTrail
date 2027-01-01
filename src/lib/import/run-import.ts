import { batchFlights, type IndexedFlight } from './model';

import type { CreateFlight } from '#lib/db/types.ts';
import type { ImportOutcome } from '#lib/server/flight/plan-import.ts';
import { getErrorText } from '#lib/utils/error.ts';

/** Keeps a request under the server's body size limit. */
const BATCH_SIZE = 50;

type ImportHandlers = {
  /** Saves all of these flights or none, and says what happened to each. */
  send: (flights: CreateFlight[]) => Promise<ImportOutcome[]>;
  onsaved: (outcomes: Map<number, ImportOutcome>) => void;
  /** A flight that the server refuses, and why. */
  onrefused: (index: number, problem: string) => void;
};

export const importErrorMessage = (
  error: unknown,
  fallback = 'Unknown import error',
) => getErrorText(error) || fallback;

/** `fetch` rejects with a `TypeError` when the server can't be reached. */
const isUnanswered = (error: unknown) =>
  error instanceof TypeError ||
  (error instanceof Error && error.cause instanceof TypeError) ||
  (error as { data?: { code?: string } } | null)?.data?.code === 'UNAUTHORIZED';

/** Halves a refused batch until only the flights at fault are left out. */
const sendBatch = async (
  batch: IndexedFlight[],
  handlers: ImportHandlers,
): Promise<void> => {
  let outcomes: ImportOutcome[];
  try {
    outcomes = await handlers.send(batch.map(({ flight }) => flight));
  } catch (error) {
    // That says nothing about the flights, so they can still be imported.
    if (isUnanswered(error)) throw error;
    if (batch.length === 1) {
      handlers.onrefused(batch[0]!.index, importErrorMessage(error));
      return;
    }
    // Split along date and route groups where possible, so a retry doesn't
    // separate look-alikes the server only tells apart within one request.
    const half = Math.ceil(batch.length / 2);
    const grouped = batchFlights(batch, half);
    const parts =
      grouped.length > 1 ? grouped : [batch.slice(0, half), batch.slice(half)];
    for (const part of parts) await sendBatch(part, handlers);
    return;
  }
  handlers.onsaved(
    new Map(batch.map(({ index }, at) => [index, outcomes[at]!])),
  );
};

/*
 * Saves flights in batches, and reports each batch when it is done. Rejects
 * when the server can't be reached any more: what was reported is saved, and
 * the rest can be sent again.
 */
export const runImport = async (
  flights: IndexedFlight[],
  handlers: ImportHandlers,
): Promise<void> => {
  for (const batch of batchFlights(flights, BATCH_SIZE))
    await sendBatch(batch, handlers);
};
