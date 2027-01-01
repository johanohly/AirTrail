import { batchFlights, type IndexedFlight } from './model';

import type { CreateFlight } from '#lib/db/types.ts';
import type { ImportOutcome } from '#lib/server/flight/plan-import.ts';
import { getErrorText } from '#lib/utils/error.ts';

/** Keeps a request under the server's body size limit. */
const BATCH_SIZE = 50;
/** So many flights in a row say that it's the server, and not the flights. */
const MAX_FAILURES_IN_A_ROW = 3;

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

type RequestError = {
  cause?: unknown;
  data?: { code?: string };
  meta?: { response?: { status?: number } };
};

/** The session ended, or another import of this user is running. */
const NOT_NOW = new Set(['UNAUTHORIZED', 'CONFLICT']);

/*
 * Nothing says whether these flights are saved, or they can't be now. `fetch`
 * rejects with a `TypeError` when it gets no answer, and a proxy answers for a
 * server that doesn't. Sending them again could then save them twice.
 */
const isUnanswered = (error: RequestError) =>
  error instanceof TypeError ||
  error.cause instanceof TypeError ||
  NOT_NOW.has(error.data?.code ?? '') ||
  (!error.data && (error.meta?.response?.status ?? 0) >= 500);

/** The server failed, which says nothing about the flight. */
const isServerTrouble = ({ data }: RequestError) =>
  data?.code === 'INTERNAL_SERVER_ERROR';

/*
 * Saves flights in batches, and reports each batch when it is done. A refused
 * batch is halved until only the flights at fault are left out. Rejects when
 * the server is in trouble: what was reported is saved, and the rest can be
 * sent again.
 */
export const runImport = async (
  flights: IndexedFlight[],
  { send, onsaved, onrefused }: ImportHandlers,
): Promise<void> => {
  let failuresInARow = 0;

  const reportFailure = (index: number, error: RequestError) => {
    if (!isServerTrouble(error)) {
      onrefused(index, importErrorMessage(error));
      return;
    }
    failuresInARow++;
    if (failuresInARow >= MAX_FAILURES_IN_A_ROW) throw error;
  };

  const sendBatch = async (batch: IndexedFlight[]): Promise<void> => {
    let outcomes: ImportOutcome[];
    try {
      outcomes = await send(batch.map(({ flight }) => flight));
    } catch (error) {
      if (isUnanswered(error as RequestError)) throw error;
      if (batch.length === 1) {
        reportFailure(batch[0]!.index, error as RequestError);
        return;
      }
      // Split along date and route groups where possible, so a retry doesn't
      // separate look-alikes the server only tells apart within one request.
      const half = Math.ceil(batch.length / 2);
      const grouped = batchFlights(batch, half);
      const parts =
        grouped.length > 1
          ? grouped
          : [batch.slice(0, half), batch.slice(half)];
      for (const part of parts) await sendBatch(part);
      return;
    }
    failuresInARow = 0;
    onsaved(new Map(batch.map(({ index }, at) => [index, outcomes[at]!])));
  };

  for (const batch of batchFlights(flights, BATCH_SIZE)) await sendBatch(batch);
};
