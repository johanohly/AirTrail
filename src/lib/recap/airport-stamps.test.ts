import { expect, it } from 'vitest';

import { applyStamps, compareStamps } from './airport-stamps';

const a = { id: 1, iata: 'AAA' };
const b = { id: 2, iata: null };
const flight = { from: a, to: b };

it('records a first visit quietly, even with no flights', () => {
  expect(compareStamps([], null)).toEqual({
    initial: true,
    added: [],
    removed: [],
  });
  expect(compareStamps([flight], null)).toEqual({
    initial: true,
    added: [1, 2],
    removed: [],
  });
  expect(compareStamps([flight], [])).toEqual({
    initial: false,
    added: [1, 2],
    removed: [],
  });
});

it('ignores codes, missing airports, repeated visits and reordering', () => {
  const renamed = { ...a, iata: 'BBB' };
  expect(
    compareStamps([flight, { from: renamed, to: null }], [2, 1]),
  ).toBeNull();
  expect(compareStamps([{ from: null, to: null }], [])).toBeNull();
});

it('drops a deleted or merged airport and can stamp it again on a later visit', () => {
  const change = compareStamps([{ from: a, to: a }], [1, 2])!;
  expect(applyStamps([1, 2], change)).toEqual({ airportIds: [1], fresh: [] });
  expect(applyStamps([1], compareStamps([flight], [1])!).fresh).toEqual([2]);
});

it('awards a stamp once across retries and preserves changes made on another device', () => {
  const change = compareStamps([flight], [1])!;
  const first = applyStamps([1, 3], change);
  expect(first).toEqual({ airportIds: [1, 3, 2], fresh: [2] });
  expect(applyStamps(first.airportIds, change)).toEqual({
    ...first,
    fresh: [],
  });
  expect(applyStamps([2], change).airportIds).toEqual([2]);
});
