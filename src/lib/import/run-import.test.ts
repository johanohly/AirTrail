import { describe, expect, it, vi } from 'vitest';

import { createEmptyImportUnknowns } from './model';
import { runImport } from './run-import';

import type { CreateFlight } from '#lib/db/types.ts';

const flight = (note: string, day = 1) =>
  ({
    date: `2025-01-${String(day).padStart(2, '0')}`,
    from: { id: 1 },
    to: { id: 2 },
    note,
  }) as unknown as CreateFlight;
const many = (count: number) =>
  Array.from({ length: count }, (_, i) => flight(String(i), (i % 28) + 1));

/** A server that stores every batch without a flight noted as `bad`. */
const server = () => {
  const stored: string[] = [];
  const send = vi.fn(async (flights: CreateFlight[]) => {
    if (flights.some(({ note }) => note === 'bad'))
      throw new Error('Arrival must be after departure');
    stored.push(...flights.map(({ note }) => note!));
    return {
      insertedFlights: flights.length,
      updatedFlights: 0,
      attachedPassengers: 0,
    };
  });
  return { send, stored };
};

const run = (
  flights: CreateFlight[],
  options: Partial<Parameters<typeof runImport>[1]> = {},
  unknowns = createEmptyImportUnknowns(),
) =>
  runImport(
    { flights, unknowns },
    { handled: new Set(), send: server().send, ...options },
  );

describe('runImport', () => {
  it('sends every flight once, in batches of at most 50', async () => {
    const { send, stored } = server();
    const result = await run(many(120), { send });

    expect(result).toMatchObject({ inserted: 120, failures: [] });
    expect(new Set(stored).size).toBe(120);
    for (const [batch] of send.mock.calls)
      expect(batch.length).toBeLessThanOrEqual(50);
  });

  it('leaves out only the flight the server refuses', async () => {
    const { send, stored } = server();
    const flights = many(60);
    flights[17] = flight('bad', 18);
    const handled = new Set<number>();
    const result = await run(flights, { send, handled });

    expect(result.inserted).toBe(59);
    expect(stored).toHaveLength(59);
    expect(result.failures).toEqual([
      { index: 17, message: 'Arrival must be after departure' },
    ]);
    expect(handled.has(17)).toBe(false);
  });

  it('keeps look-alikes in one request when it retries', async () => {
    const { send, stored } = server();
    await run(
      [flight('spring', 5), flight('bad', 1), ...many(4), flight('autumn', 5)],
      { send },
    );

    expect(stored).toHaveLength(6);
    const together = send.mock.calls.some(([batch]) => {
      const notes = batch.map(({ note }) => note);
      return (
        !notes.includes('bad') &&
        notes.includes('spring') &&
        notes.includes('autumn')
      );
    });
    expect(together).toBe(true);
  });

  it('holds back unknown codes, and airports even when continuing', async () => {
    const unknowns = {
      airports: { XXX: [0] },
      airlines: { ZZ: [1] },
      aircraft: { A999: [2] },
    };
    const handled = new Set<number>();
    const { send, stored } = server();
    const flights = [
      flight('airport'),
      flight('airline'),
      flight('aircraft'),
      flight('ready'),
    ];

    expect(await run(flights, { send, handled }, unknowns)).toMatchObject({
      inserted: 1,
      unknowns,
    });
    expect(stored).toEqual(['ready']);

    const rest = await run(
      flights,
      { send, handled, allowUnmappedOptional: true },
      unknowns,
    );
    expect(stored).toEqual(['ready', 'airline', 'aircraft']);
    expect(rest.unknowns).toEqual({
      airports: { XXX: [0] },
      airlines: {},
      aircraft: {},
    });
  });
});
