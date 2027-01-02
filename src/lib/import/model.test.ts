import { describe, expect, it } from 'vitest';

import { batchFlights } from './model';

import type { CreateFlight } from '#lib/db/types.ts';

const flight = (date: string) => ({ date }) as CreateFlight;

describe('batchFlights', () => {
  const indexed = (dates: string[]) =>
    dates.map((date, index) => ({ flight: flight(date), index }));
  const indices = (dates: string[], size: number) =>
    batchFlights(indexed(dates), size).map((batch) =>
      batch.map(({ index }) => index),
    );

  it('fills batches up to the size, in file order', () => {
    expect(indices(['a', 'b', 'c', 'd', 'e'], 2)).toEqual([
      [0, 1],
      [2, 3],
      [4],
    ]);
  });

  it('keeps flights on the same date and route in one batch', () => {
    expect(indices(['a', 'b', 'c', 'b'], 2)).toEqual([[0], [1, 3], [2]]);
    expect(indices(['a', 'a', 'a', 'b'], 2)).toEqual([[0, 1, 2], [3]]);
  });
});
