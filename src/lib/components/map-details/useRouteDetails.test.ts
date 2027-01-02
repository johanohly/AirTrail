import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Airport, Flight } from '#lib/db/types.ts';
import { closeMapDetails, openRouteDetails } from '#lib/state.svelte.ts';
import { prepareFlightData } from '#lib/utils/index.ts';

import { useRouteDetails } from './useRouteDetails.svelte';

vi.mock('$app/state', () => ({ page: { data: {} } }));

const airport = (id: number) => ({ id, tz: 'UTC', lon: 0, lat: 0 }) as Airport;

const flightOn = (id: number, date: string) =>
  ({
    id,
    from: airport(1),
    to: airport(2),
    date,
    datePrecision: 'day',
    duration: null,
    passengers: [],
  }) as unknown as Flight;

const lastFlown = (...dates: string[]) => {
  const flights = prepareFlightData(
    dates.map((date, index) => flightOn(index + 1, date)),
  );
  return useRouteDetails(
    () => flights,
    () => undefined,
    () => undefined,
    () => new Set(),
  ).lastFlownLabel;
};

describe('last flown', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2026-06-15T12:00:00Z') });
    openRouteDetails({ a: '1', b: '2' });
  });
  afterEach(() => {
    closeMapDetails();
    vi.useRealTimers();
  });

  it('is the newest flight that has already happened', () => {
    expect(lastFlown('2025-02-01', '2026-03-10', '2026-09-20')).toBe(
      'Mar 10, 2026',
    );
  });

  it('is empty while every flight is upcoming', () => {
    expect(lastFlown('2026-09-20', '2026-12-01')).toBeNull();
  });
});
