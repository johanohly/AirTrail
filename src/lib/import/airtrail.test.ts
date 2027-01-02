import { beforeEach, describe, expect, it, vi } from 'vitest';

import { processAirTrailFile } from './airtrail';

import { flightInputSchema } from '#lib/api/v1/schemas.ts';
import { BACKUP_SCHEMA_VERSION } from '#lib/backup.ts';
import {
  MAX_FLIGHT_TEXT_LENGTH,
  MAX_GUEST_NAME_LENGTH,
  MAX_NOTE_LENGTH,
  MAX_SEAT_NUMBER_LENGTH,
} from '#lib/flight/fields.ts';

const {
  getAirportByIcao,
  getAirlineByIcao,
  getAirlineByName,
  getAircraftByIcao,
  getAircraftByName,
  userListQuery,
  listDefinitions,
  currentUser,
} = vi.hoisted(() => ({
  listDefinitions: vi.fn(),
  getAirportByIcao: vi.fn(async (icao: string) => ({
    id: 1,
    icao,
    tz: 'UTC',
  })),
  getAirlineByIcao: vi.fn(async (icao: string) => ({
    id: 2,
    icao,
    name: `${icao} Airways`,
  })),
  getAirlineByName: vi.fn(async (name: string) => ({
    id: 3,
    icao: null,
    name,
  })),
  getAircraftByIcao: vi.fn(async (icao: string) => ({
    id: 4,
    icao,
    name: `${icao} Aircraft`,
  })),
  getAircraftByName: vi.fn(async (name: string) => ({
    id: 5,
    icao: null,
    name,
  })),
  userListQuery: vi.fn(async () => [
    {
      id: 'local-user',
      username: 'john',
      displayName: 'John Local',
    },
  ]),
  currentUser: {
    id: 'local-user',
    username: 'john',
    role: 'user',
  },
}));

vi.mock('$app/state', () => ({
  page: {
    data: {
      user: currentUser,
    },
  },
}));

vi.mock('#lib/trpc/index.ts', () => ({
  api: {
    user: {
      list: {
        query: userListQuery,
      },
    },
    customField: { listDefinitions: { query: listDefinitions } },
  },
}));

vi.mock('#lib/utils/data/airports/cache.ts', () => ({
  getAirportByIcao,
}));

vi.mock('#lib/utils/data/airlines.ts', () => ({
  getAirlineByIcao,
  getAirlineByName,
}));

vi.mock('#lib/utils/data/aircraft.ts', () => ({
  getAircraftByIcao,
  getAircraftByName,
}));

const baseOptions = {
  filterOwner: false,
  airlineFromFlightNumber: false,
  importMode: 'personal' as const,
};

const exportedUsers = [
  {
    id: 'export-user',
    username: 'john',
    displayName: 'John Export',
  },
];

const seat = {
  userId: 'export-user',
  guestName: null,
  seat: 'window',
  seatNumber: '12A',
  seatClass: 'economy',
  flightReason: 'leisure',
  customFields: {},
};

const flightBase = {
  date: '2024-06-14',
  departure: '2024-06-14T10:00:00.000Z',
  arrival: '2024-06-14T12:00:00.000Z',
  duration: 7200,
  flightNumber: 'SK123',
  aircraftReg: null,
  note: null,
  passengers: [seat],
};

const airportObject = (icao: string, id?: number) => ({
  ...(id ? { id } : {}),
  type: 'large_airport',
  name: `${icao} Airport`,
  municipality: null,
  lat: 55.0,
  lon: 12.0,
  continent: 'EU',
  country: 'DK',
  icao,
  iata: null,
  tz: 'UTC',
  custom: false,
});

describe('processAirTrailFile', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.assign(currentUser, {
      id: 'local-user',
      username: 'john',
      role: 'user',
    });
    userListQuery.mockResolvedValue([
      {
        id: 'local-user',
        username: 'john',
        displayName: 'John Local',
      },
    ]);
  });

  it('restores the longest values the API can store', async () => {
    const text = 'x'.repeat(MAX_FLIGHT_TEXT_LENGTH);
    const longest = {
      flightNumber: text,
      aircraftReg: text,
      departureTerminal: text,
      arrivalRunway: text,
      note: 'x'.repeat(MAX_NOTE_LENGTH),
      duration: 0,
    };
    const guest = {
      ...seat,
      userId: null,
      guestName: 'x'.repeat(MAX_GUEST_NAME_LENGTH),
      seatNumber: 'x'.repeat(MAX_SEAT_NUMBER_LENGTH),
    };
    expect(
      flightInputSchema.safeParse({
        ...longest,
        date: '2024-06-14',
        fromId: 1,
        toId: 1,
        passengers: [guest],
      }).success,
    ).toBe(true);

    const { flights } = await processAirTrailFile(
      JSON.stringify({
        schemaVersion: BACKUP_SCHEMA_VERSION,
        users: exportedUsers,
        flights: [
          {
            ...flightBase,
            ...longest,
            from: airportObject('EKCH'),
            to: airportObject('EIDW'),
            airline: null,
            aircraft: null,
            passengers: [seat, guest],
          },
        ],
      }),
      { ...baseOptions, userMapping: { 'export-user': 'local-user' } },
    );

    expect(flights[0]).toMatchObject(longest);
    expect(flights[0]!.passengers[1]).toMatchObject({
      guestName: guest.guestName,
      seatNumber: guest.seatNumber,
    });
  });

  it.each(['personal', 'restore'] as const)(
    'keeps the custom fields of everyone on a flight in a %s import',
    async (importMode) => {
      listDefinitions.mockImplementation(
        async ({ entityType }: { entityType: string }) => [
          {
            id: 1,
            entityType,
            key: 'meal',
            label: 'Meal',
            fieldType: 'text',
            active: true,
            order: 0,
          },
        ],
      );
      const other = { id: 'other', username: 'jane', displayName: 'Jane' };
      const withMeal = (meal: string, values: object) => ({
        ...seat,
        ...values,
        customFields: { meal },
      });
      const { flights, backupFields } = await processAirTrailFile(
        JSON.stringify({
          schemaVersion: BACKUP_SCHEMA_VERSION,
          users: [...exportedUsers, other],
          customFields: 'broken',
          flights: [
            {
              ...flightBase,
              from: airportObject('EKCH'),
              to: airportObject('EIDW'),
              airline: null,
              aircraft: null,
              passengers: [
                withMeal('Vegan', {}),
                // Both become the guest Jane.
                withMeal('Kosher', { userId: 'other' }),
                withMeal('Other', { userId: null, guestName: 'Jane' }),
              ],
              customFields: { meal: 'Shared' },
            },
          ],
        }),
        { ...baseOptions, importMode },
      );
      expect(flights).toMatchObject([
        {
          customFields: { meal: 'Shared' },
          passengers: [
            { userId: 'local-user', customFields: { meal: 'Vegan' } },
            { guestName: 'Jane', customFields: { meal: 'Kosher' } },
          ],
        },
      ]);
      expect(flights[0]!.passengers).toHaveLength(2);
      expect(backupFields).toMatchObject({ missing: [], problems: [] });
    },
  );

  it('restores a flight with only guests', async () => {
    const { flights } = await processAirTrailFile(
      JSON.stringify({
        schemaVersion: BACKUP_SCHEMA_VERSION,
        users: exportedUsers,
        flights: [
          {
            ...flightBase,
            from: airportObject('EKCH'),
            to: airportObject('EIDW'),
            airline: null,
            aircraft: null,
            passengers: [{ ...seat, userId: null, guestName: 'Guest' }],
          },
        ],
      }),
      { ...baseOptions, importMode: 'restore' },
    );

    expect(flights[0]!.passengers).toMatchObject([
      { userId: null, guestName: 'Guest' },
    ]);
  });

  it('imports later v3 JSON exports with nested airport, airline, and aircraft objects', async () => {
    const content = JSON.stringify({
      schemaVersion: BACKUP_SCHEMA_VERSION,
      users: exportedUsers,
      flights: [
        {
          ...flightBase,
          datePrecision: 'month',
          from: airportObject('EKCH'),
          to: airportObject('EIDW'),
          airline: {
            name: 'Scandinavian Airlines',
            icao: 'SAS',
            iata: 'SK',
          },
          aircraft: {
            name: 'Airbus A320neo',
            icao: 'A20N',
          },
          departureScheduled: '2024-06-14T09:45:00.000Z',
          arrivalScheduled: null,
          takeoffScheduled: null,
          takeoffActual: null,
          landingScheduled: null,
          landingActual: '2024-06-14T11:58:00.000Z',
        },
      ],
    });

    const result = await processAirTrailFile(content, baseOptions);

    expect(result.flights).toHaveLength(1);
    expect(result.unknowns.airports).toEqual({});
    expect(result.unknowns.airlines).toEqual({});
    expect(getAirportByIcao).toHaveBeenCalledWith('EKCH');
    expect(getAirportByIcao).toHaveBeenCalledWith('EIDW');
    expect(getAirlineByIcao).toHaveBeenCalledWith('SAS');
    expect(getAircraftByIcao).toHaveBeenCalledWith('A20N');

    const flight = result.flights[0]!;
    expect(flight.datePrecision).toBe('month');
    expect(flight.departureScheduled).toBe('2024-06-14T09:45:00.000Z');
    expect(flight.landingActual).toBe('2024-06-14T11:58:00.000Z');
    expect(flight.passengers).toEqual([
      {
        ...seat,
        userId: 'local-user',
      },
    ]);
  });

  it('keeps a manual distance from the export', async () => {
    const content = JSON.stringify({
      schemaVersion: BACKUP_SCHEMA_VERSION,
      users: exportedUsers,
      flights: [
        {
          ...flightBase,
          from: airportObject('EKCH'),
          to: airportObject('EKCH'),
          airline: null,
          aircraft: null,
          manualDistance: 106,
          trackDistance: 120,
        },
      ],
    });

    const result = await processAirTrailFile(content, baseOptions);

    expect(result.flights[0]!.manualDistance).toBe(106);
    expect(result.flights[0]).not.toHaveProperty('trackDistance');
  });

  it('imports v3.0 JSON exports with nested database IDs and no timetable fields', async () => {
    const content = JSON.stringify({
      users: exportedUsers,
      flights: [
        {
          ...flightBase,
          fromId: 10,
          toId: 11,
          airlineId: 12,
          aircraftId: 13,
          from: airportObject('EKCH', 10),
          to: airportObject('EIDW', 11),
          airline: {
            id: 12,
            name: 'Scandinavian Airlines',
            icao: 'SAS',
            iata: 'SK',
          },
          aircraft: {
            id: 13,
            name: 'Airbus A320neo',
            icao: 'A20N',
          },
        },
      ],
    });

    const result = await processAirTrailFile(content, baseOptions);

    expect(result.flights).toHaveLength(1);
    expect(result.flights[0]?.from).toMatchObject({ icao: 'EKCH' });
    expect(result.flights[0]?.to).toMatchObject({ icao: 'EIDW' });
    expect(result.flights[0]?.datePrecision).toBe('day');
    expect(result.flights[0]?.departureScheduled).toBeNull();
    expect(result.flights[0]?.arrivalScheduled).toBeNull();
    expect(result.flights[0]?.takeoffScheduled).toBeNull();
    expect(result.flights[0]?.takeoffActual).toBeNull();
    expect(result.flights[0]?.landingScheduled).toBeNull();
    expect(result.flights[0]?.landingActual).toBeNull();
  });

  it('moves legacy flight reasons onto legacy seats', async () => {
    const { passengers, ...legacyFlight } = flightBase;
    const content = JSON.stringify({
      users: exportedUsers,
      flights: [
        {
          ...legacyFlight,
          flightReason: 'business',
          seats: passengers.map(({ flightReason: _, ...seat }) => seat),
          from: airportObject('EKCH'),
          to: airportObject('EIDW'),
          airline: null,
          aircraft: null,
        },
      ],
    });

    const result = await processAirTrailFile(content, baseOptions);

    expect(result.flights[0]?.passengers[0]?.flightReason).toBe('business');
  });

  it('imports pre-v3 exports without asking for the format', async () => {
    const content = JSON.stringify({
      users: exportedUsers,
      flights: [
        {
          date: '2023-03-02',
          from: { code: 'EKCH' },
          to: { code: 'EIDW' },
          departure: null,
          arrival: null,
          duration: null,
          airline: 'SAS',
          flightNumber: 'SK123',
          aircraft: 'A20N',
          aircraftReg: null,
          flightReason: 'business',
          note: null,
          seats: [
            {
              userId: 'export-user',
              guestName: null,
              seat: 'window',
              seatNumber: '12A',
              seatClass: 'economy',
            },
          ],
        },
      ],
    });

    const result = await processAirTrailFile(content, baseOptions);

    expect(result.flights).toHaveLength(1);
    expect(result.flights[0]?.airline).toMatchObject({ icao: 'SAS' });
    expect(result.flights[0]?.passengers).toEqual([
      expect.objectContaining({ userId: 'local-user', seatNumber: '12A' }),
    ]);
    expect(result.exportedUsers).toEqual([]);
  });

  it('restores users whose names break the sign-up rules', async () => {
    const users = [
      ...exportedUsers,
      { id: 'sso-user', username: 'jane@example.com', displayName: ' ' },
      { id: 'bo', username: 'bo', displayName: 'Bo ' },
    ];
    const { exportedUsers: found, flights } = await processAirTrailFile(
      JSON.stringify({
        schemaVersion: BACKUP_SCHEMA_VERSION,
        users,
        flights: [
          {
            ...flightBase,
            from: airportObject('EKCH'),
            to: airportObject('EIDW'),
            airline: null,
            aircraft: null,
            passengers: [seat, { ...seat, userId: 'sso-user' }],
          },
        ],
      }),
      baseOptions,
    );

    // A blank name would be invisible.
    expect(found[1]).toMatchObject({
      username: 'jane@example.com',
      displayName: 'jane@example.com',
    });
    expect(found[2]).toMatchObject({ username: 'bo', displayName: 'Bo ' });
    expect(flights[0]!.passengers[1]!.guestName).toBe('jane@example.com');
  });

  describe('flights it cannot read', () => {
    const current = {
      ...flightBase,
      from: airportObject('EKCH'),
      to: airportObject('EIDW'),
      airline: null,
      aircraft: null,
    };
    const beforeV3 = {
      date: '2023-03-02',
      from: { code: 'EKCH' },
      to: { code: 'EIDW' },
      departure: null,
      arrival: null,
      duration: null,
      airline: 'SAS',
      flightNumber: 'SK123',
      aircraft: null,
      aircraftReg: null,
      flightReason: null,
      note: null,
      seats: [
        {
          userId: 'export-user',
          guestName: null,
          seat: null,
          seatNumber: null,
          seatClass: null,
        },
      ],
    };

    it.each([
      ['a backup', { schemaVersion: BACKUP_SCHEMA_VERSION }, current],
      ['a v3.0 export', {}, current],
      ['a pre-v3 export', {}, beforeV3],
    ])('are skipped and counted in %s', async (_, file, flight) => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const result = await processAirTrailFile(
        JSON.stringify({
          ...file,
          users: exportedUsers,
          flights: [
            { ...flight, from: null },
            flight,
            { ...flight, duration: -100 },
          ],
        }),
        baseOptions,
      );

      expect(result.flights).toHaveLength(1);
      expect(result.skippedRows).toBe(2);
      expect(warn.mock.calls.map(([message]) => message)).toEqual([
        'Skipping flight 1: ',
        'Skipping flight 3: ',
      ]);
      warn.mockRestore();
    });
  });

  it('rejects exports from a newer backup format', async () => {
    const content = JSON.stringify({
      schemaVersion: BACKUP_SCHEMA_VERSION + 1,
      users: exportedUsers,
      flights: [],
    });

    await expect(processAirTrailFile(content, baseOptions)).rejects.toThrow(
      'This file needs a newer version of AirTrail',
    );
  });

  it('preserves a custom reason from a backup even when it is absent from settings', async () => {
    const content = JSON.stringify({
      users: exportedUsers,
      flights: [
        {
          ...flightBase,
          passengers: flightBase.passengers.map((passenger) => ({
            ...passenger,
            flightReason: 'Study abroad',
          })),
          from: airportObject('EKCH'),
          to: airportObject('EIDW'),
          airline: null,
          aircraft: null,
        },
      ],
    });
    const result = await processAirTrailFile(content, baseOptions);
    expect(result.flights[0]?.passengers[0]?.flightReason).toBe('Study abroad');
  });

  it('falls back to names when nested airline or aircraft objects have no ICAO code', async () => {
    const content = JSON.stringify({
      users: exportedUsers,
      flights: [
        {
          ...flightBase,
          from: airportObject('EKCH'),
          to: airportObject('EIDW'),
          airline: {
            name: 'Private Operator',
            icao: null,
            iata: null,
          },
          aircraft: {
            name: 'Unknown Aircraft',
            icao: null,
          },
        },
      ],
    });

    const result = await processAirTrailFile(content, baseOptions);

    expect(result.flights).toHaveLength(1);
    expect(getAirlineByName).toHaveBeenCalledWith('Private Operator');
    expect(getAircraftByName).toHaveBeenCalledWith('Unknown Aircraft');
    expect(result.flights[0]?.airline).toMatchObject({
      name: 'Private Operator',
    });
    expect(result.flights[0]?.aircraft).toMatchObject({
      name: 'Unknown Aircraft',
    });
  });

  it.each([
    ['R22', { name: 'Robinson R22', icao: 'R22' }, getAircraftByIcao],
    ['Homebuilt', { name: 'Homebuilt', icao: null }, getAircraftByName],
  ])(
    'reports and applies mappings for the unknown aircraft %s',
    async (key, aircraft, lookup) => {
      const content = JSON.stringify({
        users: exportedUsers,
        flights: [
          {
            ...flightBase,
            from: airportObject('EKCH'),
            to: airportObject('EIDW'),
            airline: null,
            aircraft,
          },
        ],
      });
      lookup.mockResolvedValueOnce(null as never);

      const unresolved = await processAirTrailFile(content, baseOptions);
      expect(unresolved.flights[0]?.aircraft).toBeNull();
      expect(unresolved.unknowns.aircraft).toEqual({ [key]: [0] });

      const mapped = { id: 7, name: 'Mapped', icao: null, sourceId: null };
      const resolved = await processAirTrailFile(content, {
        ...baseOptions,
        aircraftMapping: { [key]: mapped },
      });
      expect(resolved.flights[0]?.aircraft).toEqual(mapped);
      expect(resolved.unknowns.aircraft).toEqual({});
    },
  );

  it('limits personal imports to the selected exported account', async () => {
    const otherUser = {
      id: 'export-other',
      username: 'jane',
      displayName: 'Jane Export',
    };
    userListQuery.mockResolvedValue([
      {
        id: 'local-user',
        username: 'john',
        displayName: 'John Local',
      },
      {
        id: 'local-other',
        username: 'jane',
        displayName: 'Jane Local',
      },
    ]);

    const content = JSON.stringify({
      users: [...exportedUsers, otherUser],
      flights: [
        {
          ...flightBase,
          from: airportObject('EKCH'),
          to: airportObject('EIDW'),
          airline: null,
          aircraft: null,
          passengers: [
            seat,
            {
              ...seat,
              userId: otherUser.id,
              seatNumber: '12B',
            },
          ],
        },
        {
          ...flightBase,
          flightNumber: 'SK456',
          from: airportObject('EIDW'),
          to: airportObject('EKCH'),
          airline: null,
          aircraft: null,
          passengers: [{ ...seat, userId: otherUser.id }],
        },
      ],
    });

    const result = await processAirTrailFile(content, {
      ...baseOptions,
      userMapping: { 'export-user': 'local-user' },
    });

    expect(result.flights).toHaveLength(1);
    expect(result.flights[0]?.passengers).toEqual([
      { ...seat, userId: 'local-user' },
      {
        ...seat,
        userId: null,
        guestName: 'Jane Export',
        seatNumber: '12B',
      },
    ]);
    expect(userListQuery).not.toHaveBeenCalled();
  });

  it('restores mapped passengers without adding the importing admin', async () => {
    Object.assign(currentUser, {
      id: 'import-admin',
      username: 'admin',
      role: 'admin',
    });
    userListQuery.mockResolvedValue([
      {
        id: 'import-admin',
        username: 'admin',
        displayName: 'Import Admin',
      },
      {
        id: 'local-user',
        username: 'john',
        displayName: 'John Local',
      },
    ]);

    const content = JSON.stringify({
      users: exportedUsers,
      flights: [
        {
          ...flightBase,
          from: airportObject('EKCH'),
          to: airportObject('EIDW'),
          airline: null,
          aircraft: null,
        },
      ],
    });

    const result = await processAirTrailFile(content, {
      ...baseOptions,
      importMode: 'restore',
      userMapping: { 'export-user': 'local-user' },
    });

    expect(result.flights[0]?.passengers).toEqual([
      { ...seat, userId: 'local-user' },
    ]);
    expect(result.flights[0]?.passengers).not.toContainEqual(
      expect.objectContaining({ userId: 'import-admin' }),
    );
    expect(userListQuery).toHaveBeenCalledOnce();
  });

  it('treats an explicit empty restore mapping as guest passengers', async () => {
    const content = JSON.stringify({
      users: exportedUsers,
      flights: [
        {
          ...flightBase,
          from: airportObject('EKCH'),
          to: airportObject('EIDW'),
          airline: null,
          aircraft: null,
        },
      ],
    });

    const result = await processAirTrailFile(content, {
      ...baseOptions,
      importMode: 'restore',
      userMapping: {},
    });

    expect(result.flights[0]?.passengers).toEqual([
      { ...seat, userId: null, guestName: 'John Export' },
    ]);
  });
});
