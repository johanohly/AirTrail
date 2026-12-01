import { describe, expect, it } from 'vitest';

import { buildFlightIndicators } from './flight-indicators';

import type { Airport, Flight, FlightPassenger } from '$lib/db/types';
import { prepareFlightData } from '$lib/utils';

const airport = (id: number): Airport =>
  ({ id, tz: 'UTC', lon: 0, lat: 0 }) as Airport;

const CDG = airport(1);
const JFK = airport(2);

const me = (displayName = 'Me'): FlightPassenger =>
  ({ userId: 'me', user: { id: 'me', displayName } }) as FlightPassenger;

const member = (id: string, displayName: string): FlightPassenger =>
  ({ userId: id, user: { id, displayName } }) as FlightPassenger;

const guest = (guestName: string | null): FlightPassenger =>
  ({ userId: null, guestName, user: null }) as FlightPassenger;

const flight = (overrides: Partial<Flight> = {}) =>
  prepareFlightData([
    {
      id: 1,
      from: CDG,
      to: JFK,
      date: '2026-03-12',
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
      note: null,
      passengers: [],
      ...overrides,
    } as unknown as Flight,
  ])[0]!;

const keys = (...args: Parameters<typeof buildFlightIndicators>) =>
  buildFlightIndicators(...args).map((indicator) => indicator.key);

const labelFor = (
  key: string,
  ...args: Parameters<typeof buildFlightIndicators>
) => buildFlightIndicators(...args).find((i) => i.key === key)?.label;

describe('buildFlightIndicators', () => {
  it('returns nothing for a flight with only a date', () => {
    expect(keys(flight())).toEqual([]);
  });

  it('flags a recorded track only when the flight has one', () => {
    expect(keys(flight(), { hasTrack: true })).toEqual(['track']);
    expect(keys(flight(), { hasTrack: false })).toEqual([]);
  });

  it('ignores scheduled-only times', () => {
    const scheduled = flight({
      departureScheduled: '2026-03-12T10:00:00.000Z',
      arrivalScheduled: '2026-03-12T18:00:00.000Z',
    });
    expect(keys(scheduled)).toEqual([]);
  });

  it('describes which actual times are recorded', () => {
    expect(
      labelFor(
        'actualTimes',
        flight({ departure: '2026-03-12T10:04:00.000Z' }),
      ),
    ).toBe('Actual departure time recorded');
    expect(
      labelFor(
        'actualTimes',
        flight({ landingActual: '2026-03-12T18:12:00.000Z' }),
      ),
    ).toBe('Actual arrival time recorded');
    expect(
      labelFor(
        'actualTimes',
        flight({
          departure: '2026-03-12T10:04:00.000Z',
          arrival: '2026-03-12T18:12:00.000Z',
        }),
      ),
    ).toBe('Actual departure and arrival times recorded');
  });

  it('stays quiet when the viewer is the only passenger', () => {
    expect(keys(flight({ passengers: [me()] }), { viewerId: 'me' })).toEqual(
      [],
    );
    expect(keys(flight({ passengers: [] }), { viewerId: 'me' })).toEqual([]);
  });

  it('names the companions travelling with the viewer', () => {
    const shared = flight({
      passengers: [me(), member('bob', 'Bob'), guest('Charlie')],
    });
    expect(labelFor('passengers', shared, { viewerId: 'me' })).toBe(
      'Also on board: Bob, Charlie',
    );
  });

  it('falls back to a count when companions have no name', () => {
    const shared = flight({ passengers: [me(), guest(null), guest(null)] });
    expect(labelFor('passengers', shared, { viewerId: 'me' })).toBe(
      '2 passengers recorded',
    );
  });

  it('keeps unnamed companions in a mixed passenger label', () => {
    const shared = flight({
      passengers: [me(), member('bob', 'Bob'), guest(null)],
    });
    expect(labelFor('passengers', shared, { viewerId: 'me' })).toBe(
      'Also on board: Bob +1',
    );
  });

  it('needs a real group when there is no viewer to exclude', () => {
    const solo = flight({ passengers: [member('bob', 'Bob')] });
    expect(keys(solo)).toEqual([]);

    const group = flight({
      passengers: [member('bob', 'Bob'), guest('Charlie')],
    });
    expect(labelFor('passengers', group)).toBe('Passengers: Bob, Charlie');
  });

  it('can leave passengers out when they are shown elsewhere', () => {
    const group = flight({
      passengers: [member('bob', 'Bob'), guest('Charlie')],
    });
    expect(keys(group, { includePassengers: false })).toEqual([]);
  });

  it('previews the note and truncates long ones', () => {
    expect(labelFor('note', flight({ note: '  Upgraded to J  ' }))).toBe(
      'Note: Upgraded to J',
    );
    expect(labelFor('note', flight({ note: '   ' }))).toBeUndefined();

    const long = 'a'.repeat(200);
    const label = labelFor('note', flight({ note: long }))!;
    expect(label).toBe(`Note: ${'a'.repeat(160)}…`);
  });

  it('does not split Unicode code points when truncating notes', () => {
    const note = `${'a'.repeat(159)}😀x`;
    expect(labelFor('note', flight({ note }))).toBe(
      `Note: ${'a'.repeat(159)}😀…`,
    );
  });

  it('keeps a stable order across all indicators', () => {
    const full = flight({
      departure: '2026-03-12T10:04:00.000Z',
      passengers: [me(), member('bob', 'Bob')],
      note: 'Window seat',
    });
    expect(keys(full, { hasTrack: true, viewerId: 'me' })).toEqual([
      'track',
      'actualTimes',
      'passengers',
      'note',
    ]);
  });

  it('lists custom field values one per line', () => {
    const withFields = flight({
      customFieldValues: [
        {
          key: 'booking',
          label: 'Booking',
          fieldType: 'text',
          order: 0,
          value: ' ABC123 ',
        },
        {
          key: 'lounge',
          label: 'Lounge',
          fieldType: 'boolean',
          order: 0,
          value: false,
        },
        {
          key: 'extras',
          label: 'Extras',
          fieldType: 'multi-select',
          order: 0,
          value: ['Wifi', 'Meal'],
        },
        {
          key: 'booked_on',
          label: 'Booked on',
          fieldType: 'date',
          order: 0,
          value: '2026-01-31',
        },
        {
          key: 'via',
          label: 'Via',
          fieldType: 'airport',
          order: 0,
          value: 'Heathrow',
        },
        {
          key: 'miles',
          label: 'Miles',
          fieldType: 'number',
          order: 0,
          value: 1200,
        },
      ],
    });
    const indicator = buildFlightIndicators(withFields, {
      datePrefs: { dateFormat: 'iso' },
    }).find((i) => i.key === 'customFields');

    expect(indicator?.lines).toEqual([
      'Booking: ABC123',
      'Lounge: No',
      'Extras: Wifi, Meal',
      'Booked on: 2026-01-31',
      'Via: Heathrow',
      'Miles: 1200',
    ]);
  });

  it('formats custom date values with the date preference', () => {
    const withDate = flight({
      customFieldValues: [
        {
          key: 'booked_on',
          label: 'Booked on',
          fieldType: 'date',
          order: 0,
          value: '2026-01-31',
        },
      ],
    });
    expect(
      buildFlightIndicators(withDate, {
        datePrefs: { dateFormat: 'eu' },
      }).find((i) => i.key === 'customFields')?.lines,
    ).toEqual(['Booked on: 31/01/2026']);
  });

  it('skips the custom fields indicator when every value is blank', () => {
    const blank = flight({
      customFieldValues: [
        {
          key: 'booking',
          label: 'Booking',
          fieldType: 'text',
          order: 0,
          value: '   ',
        },
        {
          key: 'extras',
          label: 'Extras',
          fieldType: 'multi-select',
          order: 0,
          value: [],
        },
      ],
    });
    expect(keys(blank)).toEqual([]);
  });
});
