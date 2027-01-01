import { TZDate } from '@date-fns/tz';
import { describe, expect, it } from 'vitest';

import { isCompletedFlight } from './timeline';
import type { Airport, Flight } from '#lib/db/types.ts';

const airport = (tz: string) => ({ tz }) as Airport;

describe('completed flights', () => {
  const now = new TZDate(2026, 5, 15, 12, 0, 'UTC');
  const flight = (fields: Partial<Flight>) =>
    ({
      date: '2026-06-15',
      datePrecision: 'day',
      from: null,
      to: null,
      departure: null,
      arrival: null,
      departureScheduled: null,
      arrivalScheduled: null,
      takeoffScheduled: null,
      takeoffActual: null,
      landingScheduled: null,
      landingActual: null,
      duration: null,
      ...fields,
    }) as Flight;

  it('counts a flight that has landed as completed', () => {
    expect(
      isCompletedFlight(flight({ arrival: '2026-06-15T11:00:00Z' }), now),
    ).toBe(true);
  });

  it('counts a flight that is still in the air as upcoming', () => {
    expect(
      isCompletedFlight(flight({ arrival: '2026-06-15T14:00:00Z' }), now),
    ).toBe(false);
  });

  it('does not expect a flight that left late to land on time', () => {
    const late = flight({
      departureScheduled: '2026-06-15T09:30:00Z',
      departure: '2026-06-15T11:30:00Z',
      arrivalScheduled: '2026-06-15T11:45:00Z',
    });

    expect(isCompletedFlight(late, now)).toBe(false);
    expect(
      isCompletedFlight(late, new TZDate(2026, 5, 15, 13, 45, 1, 'UTC')),
    ).toBe(true);
  });

  it('uses the scheduled departure of a flight flying later today', () => {
    const tonight = flight({
      departureScheduled: '2026-06-15T18:00:00Z',
    });

    expect(isCompletedFlight(tonight, now)).toBe(false);
  });

  it('counts a flight without times as upcoming for the whole of its day', () => {
    const lateEvening = new TZDate(2026, 5, 15, 23, 59, 'UTC');

    expect(isCompletedFlight(flight({}), now)).toBe(false);
    expect(isCompletedFlight(flight({}), lateEvening)).toBe(false);
  });

  it('counts a flight without times from yesterday as completed', () => {
    expect(isCompletedFlight(flight({ date: '2026-06-14' }), now)).toBe(true);
  });

  it('ends the day of a flight without times at midnight where it departs', () => {
    // Auckland is UTC+12 and Honolulu UTC-10, so 15 June ends at 12:00 UTC
    // that day in Auckland and at 10:00 UTC the next day in Honolulu.
    const fromAuckland = flight({
      from: airport('Pacific/Auckland'),
      to: airport('Pacific/Honolulu'),
    });
    const fromHonolulu = flight({
      from: airport('Pacific/Honolulu'),
      to: airport('Pacific/Auckland'),
    });

    expect(
      isCompletedFlight(fromAuckland, new TZDate(2026, 5, 15, 11, 59, 'UTC')),
    ).toBe(false);
    expect(
      isCompletedFlight(fromAuckland, new TZDate(2026, 5, 15, 12, 0, 'UTC')),
    ).toBe(true);
    expect(
      isCompletedFlight(fromHonolulu, new TZDate(2026, 5, 16, 9, 59, 'UTC')),
    ).toBe(false);
    expect(
      isCompletedFlight(fromHonolulu, new TZDate(2026, 5, 16, 10, 0, 'UTC')),
    ).toBe(true);
  });

  it('waits for the end of the month for a month-only flight', () => {
    const june = flight({ date: '2026-06-01', datePrecision: 'month' });

    expect(isCompletedFlight(june, now)).toBe(false);
  });

  it('waits for the end of the year for a year-only flight', () => {
    const thisYear = flight({ date: '2026-01-01', datePrecision: 'year' });
    const lastYear = flight({ date: '2025-01-01', datePrecision: 'year' });

    expect(isCompletedFlight(thisYear, now)).toBe(false);
    expect(isCompletedFlight(lastYear, now)).toBe(true);
  });

  it('counts a flight without a date as completed', () => {
    expect(isCompletedFlight(flight({ date: '' }), now)).toBe(true);
  });
});
