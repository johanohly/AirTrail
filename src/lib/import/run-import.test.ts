import { describe, expect, it, vi } from 'vitest';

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

const serverError = (code: string, status: number) =>
  Object.assign(new Error(code), {
    data: { code },
    meta: { response: { status } },
  });

/** Imports to a server that stores every batch without a `bad` flight. */
const run = async (flights: CreateFlight[], isReachable = () => true) => {
  const stored: string[] = [];
  const saved = new Map<number, string>();
  const refused: [number, string][] = [];
  const send = vi.fn(async (batch: CreateFlight[]) => {
    if (!isReachable())
      throw new Error('fetch failed', { cause: new TypeError('fetch failed') });
    if (batch.some(({ note }) => note === 'bad'))
      throw new Error('Arrival must be after departure');
    if (batch.some(({ note }) => note === 'cursed'))
      throw serverError('INTERNAL_SERVER_ERROR', 500);
    stored.push(...batch.map(({ note }) => note!));
    return batch.map(({ note }) => (note === 'known' ? 'known' : 'new'));
  });
  const error = await runImport(
    flights.map((flight, index) => ({ flight, index })),
    {
      send,
      onsaved: (outcomes) =>
        outcomes.forEach((outcome, index) => saved.set(index, outcome)),
      onrefused: (...refusal) => refused.push(refusal),
    },
  ).catch((error: unknown) => error);
  return { stored, saved, refused, send, error };
};

describe('runImport', () => {
  it('sends every flight once, in batches of at most 50', async () => {
    const { send, stored, saved, refused } = await run(many(120));
    expect(new Set(stored).size).toBe(120);
    expect(saved.size).toBe(120);
    expect(refused).toEqual([]);
    for (const [batch] of send.mock.calls)
      expect(batch.length).toBeLessThanOrEqual(50);
  });

  it('says what happened to each flight', async () => {
    const flights = many(60);
    flights[17] = flight('known', 18);
    const { saved } = await run(flights);
    expect(saved.get(17)).toBe('known');
    expect(saved.get(18)).toBe('new');
  });

  it('leaves out only the flight the server refuses', async () => {
    const flights = many(60);
    flights[17] = flight('bad', 18);
    const { stored, saved, refused } = await run(flights);
    expect(stored).toHaveLength(59);
    expect(saved.has(17)).toBe(false);
    expect(refused).toEqual([[17, 'Arrival must be after departure']]);
  });

  it('keeps look-alikes in one request when it retries', async () => {
    const { send, stored } = await run([
      flight('spring', 5),
      flight('bad', 1),
      ...many(4),
      flight('autumn', 5),
    ]);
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

  it('stops when the server is gone, and blames no flight for it', async () => {
    let requests = 0;
    const { send, saved, refused, error } = await run(
      many(200),
      () => ++requests <= 2,
    );
    expect(error).toBeInstanceOf(Error);
    expect(send).toHaveBeenCalledTimes(3);
    expect(saved.size).toBeGreaterThan(50);
    expect(saved.size).toBeLessThan(200);
    expect(refused).toEqual([]);
  });

  it('goes past a flight the server fails on, without calling it refused', async () => {
    const flights = many(60);
    flights[17] = flight('cursed', 18);
    const { stored, saved, refused, error } = await run(flights);
    expect(error).toBeUndefined();
    expect(stored).toHaveLength(59);
    expect(saved.has(17)).toBe(false);
    expect(refused).toEqual([]);
  });

  it('gives up on a server that fails on everything', async () => {
    const cursed = Array.from({ length: 200 }, (_, i) =>
      flight('cursed', (i % 28) + 1),
    );
    const { send, refused, error } = await run(cursed);
    expect(error).toBeInstanceOf(Error);
    expect(refused).toEqual([]);
    expect(send.mock.calls.length).toBeLessThan(15);
  });

  it.each([
    [
      'a proxy answers instead of AirTrail',
      { meta: { response: { status: 504 } } },
    ],
    ['another import is running', { data: { code: 'CONFLICT' } }],
  ])('sends nothing twice when %s', async (_, details) => {
    const send = vi.fn().mockRejectedValue(Object.assign(new Error(), details));
    const onrefused = vi.fn();
    const flights = many(120).map((flight, index) => ({ flight, index }));
    await expect(
      runImport(flights, { send, onsaved: vi.fn(), onrefused }),
    ).rejects.toThrow();
    expect(send).toHaveBeenCalledTimes(1);
    expect(onrefused).not.toHaveBeenCalled();
  });
});
