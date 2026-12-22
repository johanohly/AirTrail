import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Airport, Flight, PublicShare } from '#lib/db/types.ts';

const rows = vi.hoisted(() => ({
  share: undefined as unknown,
  flights: [] as unknown[],
  tracks: [] as unknown[],
  saved: undefined as { expiresAt: Date | null } | undefined,
}));

const chain = (result: () => unknown) => {
  const builder: Record<string, unknown> = {};
  for (const method of ['selectAll', 'where', 'returningAll'])
    builder[method] = () => builder;
  // Only the check for a taken slug selects a lone id.
  builder.select = (columns: unknown) =>
    columns === 'id' ? chain(() => undefined) : builder;
  builder.values = builder.set = (values: typeof rows.saved) => {
    rows.saved = values;
    return builder;
  };
  builder.execute = async () => result();
  builder.executeTakeFirst = async () => result();
  builder.executeTakeFirstOrThrow = async () => result();
  return builder;
};

vi.mock('#lib/db/index.ts', () => ({
  db: {
    selectFrom: (table: string) =>
      chain(() => (table === 'publicShare' ? rows.share : rows.tracks)),
    insertInto: () => chain(() => rows.saved),
    updateTable: () => chain(() => rows.saved),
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

import {
  getPublicShareData,
  sanitizeFlightData,
  validateAndSaveShare,
} from './share';

import { shareSchema } from '#lib/zod/share.ts';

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
});

describe('validateAndSaveShare', () => {
  const save = async (input: Record<string, unknown>) => {
    const result = await validateAndSaveShare(
      OWNER_ID,
      shareSchema.parse({ slug: 'trip', expiryOption: 'custom', ...input }),
    );
    expect(result.success).toBe(true);
    return rows.saved?.expiresAt?.toISOString();
  };

  it.each([
    ['America/Los_Angeles', '2027-01-01T07:59:59.999Z'],
    ['Asia/Tokyo', '2026-12-31T14:59:59.999Z'],
  ])('expires at the end of the picked day in %s', async (timeZone, expiry) => {
    rows.share = undefined;
    expect(await save({ expiresAt: '2026-12-31', timeZone })).toBe(expiry);
  });

  it.each(['Etc/Unknown', 'Not/AZone'])(
    'counts the day in UTC when the server does not know the zone %s',
    async (timeZone) => {
      rows.share = undefined;
      expect(await save({ expiresAt: '2026-12-31', timeZone })).toBe(
        '2026-12-31T23:59:59.999Z',
      );
      rows.share = { expiresAt: new Date('2026-12-31T02:30:00.000Z') };
      expect(await save({ id: 1, expiresAt: '2026-12-31', timeZone })).toBe(
        '2026-12-31T02:30:00.000Z',
      );
    },
  );

  it('keeps the exact expiry when another setting changes', async () => {
    rows.share = { expiresAt: new Date('2026-12-31T02:30:00.000Z') };
    expect(
      await save({
        id: 1,
        expiresAt: '2026-12-30',
        timeZone: 'America/Los_Angeles',
      }),
    ).toBe('2026-12-31T02:30:00.000Z');
  });
});
