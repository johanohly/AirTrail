import { describe, expect, it, vi } from 'vitest';

import { flightToFormValues } from './flight-to-form-values';

import type { Airport, Flight } from '#lib/db/types.ts';
import { AIRPORT_DETAIL_NAMES, FLIGHT_TIME_NAMES } from '#lib/flight/fields.ts';
import { flightValuesFromForm } from '#lib/server/flight/flight-form-values.ts';
import { prepareFlightData } from '#lib/utils/index.ts';
import { flightFormSchema } from '#lib/zod/flight.ts';

vi.mock('$app/state', () => ({ page: { data: { user: { id: 'me' } } } }));

const airport = (id: number, icao: string, tz: string, lat: number) =>
  ({
    id,
    icao,
    iata: null,
    name: icao,
    municipality: null,
    type: 'large_airport',
    lat,
    lon: 0,
    tz,
    continent: 'EU',
    country: 'DK',
    custom: false,
  }) as Airport;
const JFK = airport(1, 'KJFK', 'America/New_York', 40);
const NRT = airport(2, 'RJAA', 'Asia/Tokyo', 35);

const stored = (values: Partial<Flight>) =>
  ({
    id: 1,
    from: JFK,
    to: NRT,
    date: '2025-06-15',
    datePrecision: 'day',
    departure: null,
    arrival: null,
    departureScheduled: null,
    arrivalScheduled: null,
    takeoffScheduled: null,
    takeoffActual: null,
    landingScheduled: null,
    landingActual: null,
    duration: null,
    manualDistance: null,
    trackDistance: null,
    sortKey: null,
    departureTerminal: null,
    departureGate: null,
    arrivalTerminal: null,
    arrivalGate: null,
    departureRunway: null,
    arrivalRunway: null,
    flightNumber: null,
    aircraft: null,
    aircraftReg: null,
    airline: null,
    note: null,
    passengers: [
      {
        id: 5,
        flightId: 1,
        userId: 'me',
        guestName: null,
        seat: 'window',
        seatNumber: '12A',
        seatClass: 'economy',
        flightReason: 'Study abroad',
        user: null,
      },
    ],
    ...values,
  }) as unknown as Flight;

const COLUMNS = [
  'date',
  'datePrecision',
  'manualDistance',
  'flightNumber',
  'aircraftReg',
  'note',
  ...FLIGHT_TIME_NAMES,
  ...AIRPORT_DETAIL_NAMES,
] as const;
const isTime = (name: string) =>
  FLIGHT_TIME_NAMES.some((time) => time === name);
/** The stored columns, with times as moments: they are written in two ways. */
const columns = (flight: object) =>
  Object.fromEntries(
    COLUMNS.map((name) => {
      const value = (flight as Record<string, unknown>)[name];
      return [name, value && isTime(name) ? Date.parse(String(value)) : value];
    }),
  );

/** Opens a stored flight in the form and saves it without a change. */
const resave = (flight: Flight, locale: string) => {
  const [data] = prepareFlightData([flight]);
  const form = flightFormSchema.parse(flightToFormValues(data!, locale));
  const saved = flightValuesFromForm(form);
  if (!('values' in saved)) throw new Error(saved.message);
  return saved.values;
};

describe.each(['en-US', 'fr-FR'])(
  'opening and saving a flight (%s)',
  (locale) => {
    it.each([
      [
        'every field',
        {
          departure: '2025-06-15T16:05:00.000Z',
          arrival: '2025-06-16T06:10:00.000Z',
          departureScheduled: '2025-06-15T16:00:00.000Z',
          arrivalScheduled: '2025-06-16T06:00:00.000Z',
          takeoffScheduled: '2025-06-15T16:20:00.000Z',
          takeoffActual: '2025-06-15T16:25:00.000Z',
          landingScheduled: '2025-06-16T05:50:00.000Z',
          landingActual: '2025-06-16T06:00:00.000Z',
          departureTerminal: '8',
          departureGate: 'A12',
          arrivalTerminal: '1',
          arrivalGate: '37',
          departureRunway: '22R',
          arrivalRunway: '34L',
          flightNumber: 'JL5',
          aircraftReg: 'JA731J',
          manualDistance: 11_000,
          note: 'Line one\nLine two',
        },
      ],
      ['only a date', {}],
      [
        'only a month',
        {
          date: '2025-06-01',
          datePrecision: 'month' as const,
          departure: '2025-06-01T00:00:00.000Z',
        },
      ],
      [
        'only a year',
        {
          date: '2025-01-01',
          datePrecision: 'year' as const,
          departure: '2025-01-01T00:00:00.000Z',
        },
      ],
      [
        'only scheduled times',
        {
          departureScheduled: '2025-06-15T16:00:00.000Z',
          arrivalScheduled: '2025-06-16T06:00:00.000Z',
        },
      ],
      ['only a departure time', { departure: '2025-06-15T16:05:00.000Z' }],
      ['only an arrival time', { arrival: '2025-06-16T06:10:00.000Z' }],
      [
        'only takeoff and landing',
        {
          takeoffActual: '2025-06-15T16:25:00.000Z',
          landingActual: '2025-06-16T06:00:00.000Z',
        },
      ],
      [
        'a departure around midnight',
        {
          date: '2025-06-14',
          departure: '2025-06-15T03:59:00.000Z',
          arrival: '2025-06-15T15:00:00.000Z',
        },
      ],
    ])('keeps a flight with %s', (_, values) => {
      const flight = stored(values);
      expect(columns(resave(flight, locale))).toEqual(columns(flight));
    });

    it('keeps the airports and passengers', () => {
      const saved = resave(stored({}), locale);
      expect([saved.from?.id, saved.to?.id]).toEqual([JFK.id, NRT.id]);
      expect(saved.passengers).toMatchObject([
        {
          id: 5,
          userId: 'me',
          seat: 'window',
          seatNumber: '12A',
          seatClass: 'economy',
          flightReason: 'Study abroad',
        },
      ]);
    });
  },
);
