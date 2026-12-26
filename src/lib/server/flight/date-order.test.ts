import { describe, expect, it } from 'vitest';

import { findDateOrderError } from './date-order';

const EARLY = '2025-06-15T10:00:00.000Z';
const LATE = '2025-06-15T12:00:00.000Z';

const times = {
  departure: null,
  arrival: null,
  departureScheduled: null,
  arrivalScheduled: null,
  takeoffScheduled: null,
  takeoffActual: null,
  landingScheduled: null,
  landingActual: null,
};

describe('findDateOrderError', () => {
  it.each([
    ['departure', 'arrival'],
    ['departureScheduled', 'arrivalScheduled'],
    ['takeoffScheduled', 'landingScheduled'],
    ['takeoffActual', 'landingActual'],
  ])('compares %s with %s', (start, end) => {
    const order = (from: string, to: string) =>
      findDateOrderError({ ...times, [start]: from, [end]: to });
    expect(order(LATE, EARLY)?.field).toBe(end);
    expect(order(EARLY, LATE)).toBeNull();
    expect(order(LATE, LATE)).toBeNull();
  });

  it('compares moments rather than text', () => {
    expect(
      findDateOrderError({
        ...times,
        departure: '2025-06-15T12:00:00.000+02:00',
        arrival: '2025-06-15T11:00:00.000Z',
      }),
    ).toBeNull();
  });

  it('accepts a flight that is missing one of the two', () => {
    expect(findDateOrderError({ ...times, arrival: EARLY })).toBeNull();
  });
});
