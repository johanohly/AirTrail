import { describe, expect, it } from 'vitest';

import { flightValuesFromForm } from './flight-form-values';

import { flightFormSchema } from '#lib/zod/flight.ts';

const airport = (id: number, icao: string, tz: string) => ({
  id,
  icao,
  iata: null,
  name: icao,
  municipality: null,
  type: 'large_airport',
  lat: id,
  lon: 0,
  tz,
  continent: 'EU',
  country: 'DK',
  custom: false,
});

const values = (form: object) => {
  const result = flightValuesFromForm(
    flightFormSchema.parse({
      from: airport(1, 'EKCH', 'Europe/Copenhagen'),
      to: airport(2, 'EGLL', 'Europe/London'),
      departure: null,
      departureTime: null,
      departureScheduled: null,
      departureScheduledTime: null,
      arrival: null,
      arrivalTime: null,
      arrivalScheduled: null,
      arrivalScheduledTime: null,
      takeoffScheduled: null,
      takeoffScheduledTime: null,
      takeoffActual: null,
      takeoffActualTime: null,
      landingScheduled: null,
      landingScheduledTime: null,
      landingActual: null,
      landingActualTime: null,
      airline: null,
      flightNumber: null,
      aircraft: null,
      aircraftReg: null,
      note: null,
      passengers: [
        {
          userId: 'me',
          guestName: null,
          seat: null,
          seatNumber: null,
          seatClass: null,
          flightReason: null,
        },
      ],
      ...form,
    }),
  );
  if (!('values' in result)) throw new Error(result.message);
  return result.values;
};

describe('a time without its own date', () => {
  it.each([
    ['departureScheduled', '2025-01-15T11:00:00.000+00:00'],
    ['takeoffScheduled', '2025-01-15T11:00:00.000+00:00'],
    ['takeoffActual', '2025-01-15T11:00:00.000+00:00'],
    ['landingScheduled', '2025-01-15T12:00:00.000+00:00'],
    ['landingActual', '2025-01-15T12:00:00.000+00:00'],
    ['arrivalScheduled', '2025-01-15T12:00:00.000+00:00'],
    ['arrival', '2025-01-15T12:00:00.000+00:00'],
  ])('puts %s on the departure date', (field, expected) => {
    expect(
      values({
        departure: '2025-01-15T00:00:00.000Z',
        [`${field}Time`]: '12:00',
      }),
    ).toMatchObject({ [field]: expected });
  });

  it('keeps a delayed flight on its scheduled day', () => {
    expect(
      values({
        departure: '2025-01-16T00:00:00.000Z',
        departureTime: '08:00',
        departureScheduled: '2025-01-15T00:00:00.000Z',
        departureScheduledTime: '20:00',
        arrivalTime: '09:00',
        arrivalScheduledTime: '21:00',
      }),
    ).toMatchObject({
      arrival: '2025-01-16T09:00:00.000+00:00',
      arrivalScheduled: '2025-01-15T21:00:00.000+00:00',
    });
  });

  it.each([
    ['departure', '2025-01-15T11:00:00.000+00:00'],
    ['arrival', '2025-01-15T12:00:00.000+00:00'],
    ['landingActual', '2025-01-15T12:00:00.000+00:00'],
  ])('puts %s on the scheduled departure date', (field, expected) => {
    expect(
      values({
        departureScheduled: '2025-01-15T00:00:00.000Z',
        [`${field}Time`]: '12:00',
      }),
    ).toMatchObject({ [field]: expected });
  });

  it.each(['arrival', 'landingActual'])(
    'puts %s on the scheduled arrival date without an actual departure',
    (field) => {
      expect(
        values({
          departure: '2025-01-15T00:00:00.000Z',
          departureScheduled: '2025-01-15T00:00:00.000Z',
          departureScheduledTime: '20:30',
          arrivalScheduled: '2025-01-16T00:00:00.000Z',
          arrivalScheduledTime: '08:30',
          [`${field}Time`]: '08:55',
        }),
      ).toMatchObject({ [field]: '2025-01-16T08:55:00.000+00:00' });
    },
  );

  it('takes the flight time from the schedule without both actual times', () => {
    expect(
      values({
        departureScheduled: '2025-01-15T00:00:00.000Z',
        departureScheduledTime: '12:00',
        arrivalScheduled: '2025-01-15T00:00:00.000Z',
        arrivalScheduledTime: '13:05',
        arrivalTime: '13:40',
      }),
    ).toMatchObject({ duration: 125 * 60 });
  });
});
