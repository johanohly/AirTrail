import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Airport, Flight, PublicShare } from '#lib/db/types.ts';

const rows = vi.hoisted(() => ({
  share: undefined as unknown,
  flights: [] as unknown[],
  tracks: [] as unknown[],
  owner: { distanceUnit: 'mi' },
}));

const chain = (result: () => unknown) => {
  const builder: Record<string, unknown> = {};
  for (const method of ['select', 'selectAll', 'where'])
    builder[method] = () => builder;
  builder.execute = async () => result();
  builder.executeTakeFirst = async () => result();
  return builder;
};

vi.mock('#lib/db/index.ts', () => ({
  db: {
    selectFrom: (table: string) =>
      chain(() =>
        table === 'publicShare'
          ? rows.share
          : table === 'user'
            ? rows.owner
            : rows.tracks,
      ),
  },
}));
vi.mock('#lib/db/queries.ts', () => ({
  listFlightBaseQuery: () => chain(() => rows.flights),
}));
vi.mock('#lib/server/authorization/context.ts', () => ({
  loadAuthorizationContext: async () => ({}),
}));
vi.mock('#lib/server/authorization/flight.ts', () => ({
  canShareOwnFlights: () => true,
}));

import { getPublicShareData, sanitizeFlightData } from './share';

const OWNER_ID = 'owner-user-id';

const airport = (id: number, iata: string): Airport => ({
  id,
  icao: `X${iata}`,
  iata,
  lat: 55,
  lon: 12,
  tz: 'Europe/Copenhagen',
  name: `${iata} Airport`,
  municipality: iata,
  type: 'large_airport',
  continent: 'EU',
  country: 'DK',
  custom: false,
});

const flight = (): Flight => ({
  id: 1,
  date: '2025-03-14',
  datePrecision: 'day',
  departure: '2025-03-14T08:00:00.000Z',
  arrival: '2025-03-14T10:00:00.000Z',
  departureScheduled: '2025-03-14T07:55:00.000Z',
  arrivalScheduled: '2025-03-14T09:55:00.000Z',
  takeoffScheduled: null,
  takeoffActual: '2025-03-14T08:10:00.000Z',
  landingScheduled: null,
  landingActual: '2025-03-14T09:50:00.000Z',
  duration: 7200,
  manualDistance: null,
  sortKey: null,
  departureTerminal: null,
  departureGate: null,
  arrivalTerminal: null,
  arrivalGate: null,
  departureRunway: null,
  arrivalRunway: null,
  flightNumber: 'SK123',
  aircraftReg: null,
  note: null,
  from: airport(1, 'CPH'),
  to: airport(2, 'STN'),
  aircraft: null,
  airline: null,
  trackDistance: null,
  passengers: [
    {
      id: 10,
      flightId: 1,
      userId: OWNER_ID,
      guestName: null,
      seat: 'window',
      seatNumber: '12A',
      seatClass: 'economy',
      flightReason: 'secret-reason',
      user: {
        id: OWNER_ID,
        displayName: 'Alice',
        username: 'alice-login',
        avatarHash: 'avatar-hash',
      },
    },
  ],
});

const share = (overrides: Partial<PublicShare> = {}): PublicShare => ({
  id: 1,
  userId: OWNER_ID,
  slug: 'abc123',
  expiresAt: null,
  createdAt: new Date('2025-01-01T00:00:00.000Z'),
  showMap: true,
  showStats: true,
  showFlightList: true,
  flightSelection: 'all',
  dateFrom: null,
  dateTo: null,
  showFlightNumbers: true,
  showAirlines: true,
  showAircraft: true,
  showTimes: true,
  showTracks: true,
  showDates: true,
  showSeat: true,
  ...overrides,
});

describe('sanitizeFlightData', () => {
  it('hides every timestamp when dates are hidden, even with times shown', () => {
    const [sanitized] = sanitizeFlightData(
      [flight()],
      share({ showTimes: true, showDates: false }),
    );
    expect(JSON.stringify(sanitized)).not.toContain('2025-03-14');
  });

  it('keeps timestamps when both dates and times are shown', () => {
    const [sanitized] = sanitizeFlightData([flight()], share());
    expect(sanitized?.date).toBe('2025-03-14');
    expect(sanitized?.departure).toBe('2025-03-14T08:00:00.000Z');
  });

  it('shares only the display name and seat of the owner', () => {
    const [sanitized] = sanitizeFlightData([flight()], share());
    expect(sanitized?.passengers).toEqual([
      {
        user: { displayName: 'Alice' },
        seat: 'window',
        seatClass: 'economy',
        seatNumber: '12A',
      },
    ]);
    const payload = JSON.stringify(sanitized);
    for (const secret of [
      OWNER_ID,
      'alice-login',
      'avatar-hash',
      'secret-reason',
    ])
      expect(payload).not.toContain(secret);
  });

  it('drops seats when they are hidden', () => {
    const [sanitized] = sanitizeFlightData(
      [flight()],
      share({ showSeat: false }),
    );
    expect(sanitized?.passengers[0]).toMatchObject({
      seat: null,
      seatClass: null,
      seatNumber: null,
    });
  });
});

describe('getPublicShareData', () => {
  const track = {
    flightId: 1,
    track: {
      coordinates: [
        [12, 55],
        [0, 51],
      ],
      times: [1741939200, 1741946400],
    },
    sourceFormat: 'gpx',
    sourceName: null,
  };

  beforeEach(() => {
    rows.flights = [flight()];
    rows.tracks = [track];
  });

  const timeless = {
    departure: null,
    arrival: null,
    departureScheduled: null,
    arrivalScheduled: null,
    takeoffActual: null,
    landingActual: null,
  };
  const numbered = async () =>
    (await getPublicShareData('abc123')).flights.map((f) => [
      f.id,
      f.flightNumber,
    ]);

  it('sends numbers instead of database ids and keeps tracks attached', async () => {
    rows.share = share({ flightSelection: 'past' });
    rows.flights = [
      { ...flight(), id: 98765, sortKey: 98764.5, flightNumber: 'ZZ123' },
      { ...flight(), id: 65432, flightNumber: 'AA123' },
      {
        ...flight(),
        ...timeless,
        id: 76543,
        date: '2099-01-01',
        flightNumber: 'BB123',
      },
    ];
    rows.tracks = [{ ...track, flightId: 98765, sourceName: '98765.gpx' }];
    const { flights } = await getPublicShareData('abc123');
    expect(flights.map((f) => [f.id, f.flightNumber])).toEqual([
      [1, 'AA123'],
      [2, 'ZZ123'],
    ]);
    expect(JSON.stringify(flights)).not.toMatch(/98765|65432|76543|sortKey/);
    expect(flights[0]?.track).toBeUndefined();
    expect(flights[1]?.track?.coordinates).toEqual(track.track.coordinates);
  });

  it('numbers tied flights in the order the owner entered or moved them', async () => {
    rows.share = share();
    rows.flights = [
      { ...flight(), ...timeless, id: 30, flightNumber: 'A' },
      { ...flight(), ...timeless, id: 10, sortKey: 25, flightNumber: 'B' },
      { ...flight(), ...timeless, id: 20, flightNumber: 'C' },
      {
        ...flight(),
        ...timeless,
        id: 40,
        date: '2025-03-13',
        flightNumber: 'D',
      },
    ];
    expect(await numbered()).toEqual([
      [1, 'D'],
      [2, 'C'],
      [3, 'B'],
      [4, 'A'],
    ]);
  });

  it('does not number flights on dates or times the share hides', async () => {
    rows.flights = [
      { ...flight(), id: 1, flightNumber: 'late' },
      {
        ...flight(),
        ...timeless,
        id: 2,
        departure: '2025-03-14T05:00:00.000Z',
        flightNumber: 'early',
      },
      { ...flight(), id: 3, date: '2020-01-01', flightNumber: 'old' },
    ];
    rows.share = share({ showDates: false });
    expect(await numbered()).toEqual([
      [1, 'late'],
      [2, 'early'],
      [3, 'old'],
    ]);
    rows.share = share({ showTimes: false });
    expect(await numbered()).toEqual([
      [1, 'old'],
      [2, 'late'],
      [3, 'early'],
    ]);
  });

  it('drops track point times when dates are hidden', async () => {
    rows.share = share({ showTimes: true, showDates: false });
    const data = await getPublicShareData('abc123');
    expect(data.flights[0]?.track?.coordinates).toHaveLength(2);
    expect(data.flights[0]?.track?.times).toBeUndefined();
  });

  it('keeps track point times when dates and times are shown', async () => {
    rows.share = share();
    const data = await getPublicShareData('abc123');
    expect(data.flights[0]?.track?.times).toEqual(track.track.times);
  });

  it("passes along the owner's distance unit", async () => {
    rows.share = share();
    const data = await getPublicShareData('abc123');
    expect(data.ownerPreferences).toEqual({ distanceUnit: 'mi' });
  });
});
