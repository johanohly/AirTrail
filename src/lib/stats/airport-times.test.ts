import { describe, expect, it } from 'vitest';

import { airportPunctuality, taxiMinutes, typicalTaxi } from './airport-times';
import type { AirportVisit } from './airport-usage';

const at = (minutes: number) =>
  new Date(Date.UTC(2024, 0, 1, 10, minutes)).toISOString();

const visit = (
  direction: AirportVisit['direction'],
  raw: Record<string, string | null>,
) => ({ direction, flight: { raw } }) as unknown as AirportVisit;

const taxiOut = (minutes: number) =>
  visit('departure', { departure: at(0), takeoffActual: at(minutes) });

describe('taxi times', () => {
  it('runs from gate to takeoff and from landing to gate', () => {
    const raw = {
      departure: at(0),
      takeoffActual: at(17),
      landingActual: at(100),
      arrival: at(109),
    };
    expect(taxiMinutes(visit('departure', raw))).toBe(17);
    expect(taxiMinutes(visit('arrival', raw))).toBe(9);
  });

  it('skips missing and impossible times', () => {
    expect(taxiMinutes(visit('departure', { departure: at(0) }))).toBeNull();
    expect(taxiMinutes(taxiOut(-5))).toBeNull();
    expect(taxiMinutes(taxiOut(24 * 60))).toBeNull();
  });

  it('takes the median of one direction', () => {
    const visits = [
      taxiOut(10),
      taxiOut(90),
      taxiOut(14),
      visit('arrival', { landingActual: at(0), arrival: at(3) }),
    ];
    expect(typicalTaxi(visits, 'departure')).toEqual({
      minutes: 14,
      flights: 3,
    });
    expect(typicalTaxi([...visits, taxiOut(20)], 'departure')?.minutes).toBe(
      17,
    );
    expect(typicalTaxi([], 'arrival')).toBeNull();
  });
});

describe('airport punctuality', () => {
  it('judges departures by leaving and arrivals by arriving', () => {
    const left = (minutes: number) =>
      visit('departure', {
        departureScheduled: at(0),
        departure: at(minutes),
        arrivalScheduled: at(100),
        arrival: at(100),
      });
    const visits = [
      left(20),
      left(15),
      left(-3),
      left(45),
      visit('departure', { departure: at(50) }),
      visit('arrival', { arrivalScheduled: at(0), arrival: at(16) }),
    ];

    const departures = airportPunctuality(visits, 'departure');
    expect(departures.assessed).toBe(4);
    expect(departures.late.map((late) => late.delayMinutes)).toEqual([45, 20]);
    const arrivals = airportPunctuality(visits, 'arrival');
    expect([arrivals.assessed, arrivals.late.length]).toEqual([1, 1]);
  });
});
