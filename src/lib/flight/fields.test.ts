import { describe, expect, it } from 'vitest';

import {
  AIRPORT_DETAIL_NAMES,
  airportDetailLabel,
  airportDetailParts,
  FLIGHT_TIME_NAMES,
  pickAirportDetails,
} from './fields';

import { flightInputSchema } from '#lib/api/v1/schemas.ts';
import type { AirportDetails } from './fields';
import { flightSchema } from '#lib/zod/flight.ts';
import { importedFlightSchema } from '#lib/zod/imported-flight.ts';

describe('flight fields', () => {
  it.each([
    ['the form', flightSchema],
    ['the API', flightInputSchema],
    ['imports', importedFlightSchema],
  ])('are all accepted by %s', (_, schema) => {
    expect(Object.keys(schema.shape)).toEqual(
      expect.arrayContaining([...AIRPORT_DETAIL_NAMES, ...FLIGHT_TIME_NAMES]),
    );
  });

  it('are named and listed per airport', () => {
    const details: AirportDetails = {
      ...pickAirportDetails({}),
      departureTerminal: '2E',
      departureRunway: '34R',
      arrivalGate: 'B7',
    };
    expect(airportDetailLabel('departureTerminal')).toBe('Departure terminal');
    expect(airportDetailParts(details, 'departure')).toEqual([
      'Terminal 2E',
      'Runway 34R',
    ]);
    expect(airportDetailParts(details, 'arrival')).toEqual(['Gate B7']);
  });
});
