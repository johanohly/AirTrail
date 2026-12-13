import { describe, expect, it } from 'vitest';

import { prepareFlightArcData, prepareFlightData } from './data';

import type { Airport, Flight } from '#lib/db/types.ts';

const airport = (id: number, name: string, lat: number, lon: number) =>
  ({ id, name, tz: 'UTC', lat, lon, iata: name }) as Airport;

const LHR = airport(1, 'LHR', 51.47, -0.45);
const JFK = airport(2, 'JFK', 40.64, -73.78);

const flight = (id: number, date: string) =>
  ({
    id,
    from: LHR,
    to: JFK,
    date,
    datePrecision: 'day',
    departure: null,
    arrival: null,
    duration: null,
    departureScheduled: null,
    arrivalScheduled: null,
    takeoffScheduled: null,
    takeoffActual: null,
    landingScheduled: null,
    landingActual: null,
    airline: null,
  }) as unknown as Flight;

const FUTURE = '2999-01-01';
const PAST = '2000-01-01';

describe('prepareFlightArcData', () => {
  it('marks a route with only future flights as future', () => {
    const [arc] = prepareFlightArcData(prepareFlightData([flight(1, FUTURE)]));

    expect(arc?.exclusivelyFuture).toBe(true);
  });

  it('does not mark a flown route as future, whatever the order', () => {
    for (const flights of [
      [flight(1, FUTURE), flight(2, PAST)],
      [flight(2, PAST), flight(1, FUTURE)],
    ]) {
      const [arc] = prepareFlightArcData(prepareFlightData(flights));

      expect(arc?.exclusivelyFuture).toBe(false);
    }
  });
});
