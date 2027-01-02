import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Permission } from '#lib/authorization/permissions.ts';
import type { CreateFlight } from '#lib/db/types.ts';
import type { AuthorizationContext } from '#lib/server/authorization/context.ts';

const mocks = vi.hoisted(() => ({
  stored: [] as object[],
  tracked: [] as { flightId: number }[],
  values: [] as { entityType: string; entityId: string; key: string }[],
  created: vi.fn(),
  /** Whose flights were looked at. */
  listed: vi.fn(),
}));

/** Answers a query on `table`, whatever it asks. */
const query = (table: string) => {
  const rows: Record<string, unknown[]> = {
    flightTrack: mocks.tracked,
    'customFieldValue as v': mocks.values,
    customFieldDefinition: [
      { id: 1, key: 'night', label: 'Night', fieldType: 'duration' },
    ],
  };
  const self: object = new Proxy(
    {},
    {
      get: (_, name) => {
        if (name === 'execute') return async () => rows[table] ?? [];
        if (name === 'executeTakeFirst') return async () => rows[table]?.[0];
        return () => self;
      },
    },
  );
  return self;
};
const trx = {
  selectFrom: query,
  updateTable: query,
  insertInto: query,
};
vi.mock('#lib/db/index.ts', () => ({
  db: { selectFrom: (table: string) => query(table) },
}));
vi.mock('./import-lock', () => ({
  withImportLock: (_: string, save: (db: object) => unknown) => save(trx),
}));
vi.mock('#lib/db/queries.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('#lib/db/queries.ts')>()),
  createManyFlightsPrimitive: mocks.created,
  upsertFlightTrackPrimitive: async () => {},
  listFlightBaseQuery: (_: object, userId?: string) => {
    mocks.listed(userId);
    const list = {
      where: () => list,
      orderBy: () => list,
      execute: async () => mocks.stored,
    };
    return list;
  },
}));
vi.mock('./track-times', () => ({
  fillFlightTimesFromTrack: async () => {},
  withTrackEventTimes: (flight: object) => flight,
}));

const { createManyFlights } = await import('./import-flights');
const { checkManyFlights } = await import('./check-import');

const allowed = (...permissions: Permission[]): AuthorizationContext => ({
  userId: 'me',
  isOwner: false,
  roleId: 'role',
  roleName: 'Role',
  roleAssignmentSource: 'local',
  permissions: new Set(permissions),
});
const me = allowed('flight.import.own', 'flight.update.own');

const passenger = (name: string, extra: object = {}) => ({
  userId: name === 'me' ? name : null,
  guestName: name === 'me' ? null : name,
  ...extra,
});
const flight = (values: object = {}) =>
  ({
    date: '2024-05-01',
    from: { id: 1, tz: 'UTC' },
    to: { id: 2, tz: 'UTC' },
    flightNumber: 'SK1',
    airline: { id: 3 },
    passengers: [passenger('me')],
    ...values,
  }) as unknown as CreateFlight;
const stored = (values: object = {}) => ({
  ...flight({ passengers: [passenger('me', { id: 50 })] }),
  id: 5,
  ...values,
});
const track = { coordinates: [], times: [], sourceFormat: 'gpx' };

type Mode = 'personal' | 'restore';
/** The outcomes of checking and then of saving, which must be the same. */
const outcomes = async (
  flights: CreateFlight[],
  {
    authorization = me,
    dedupe = true,
    mode = 'personal' as Mode,
  }: {
    authorization?: AuthorizationContext;
    dedupe?: boolean;
    mode?: Mode;
  } = {},
) => {
  const checked = (
    await checkManyFlights(
      flights.map(({ track, ...rest }) => ({ ...rest, hasTrack: !!track })),
      authorization,
      { dedupe, mode },
    )
  ).map(({ outcome }) => outcome);
  expect(mocks.created).not.toHaveBeenCalled();
  const saved = await createManyFlights(flights, authorization, dedupe, mode);
  expect(saved).toEqual(checked);
  const inserted = mocks.created.mock.calls.flatMap(([, flights]) => flights);
  expect(inserted).toHaveLength(saved.filter((o) => o === 'new').length);
  return saved;
};

beforeEach(() => {
  mocks.listed.mockReset();
  mocks.stored = [];
  mocks.tracked = [];
  mocks.values = [];
  mocks.created
    .mockReset()
    .mockImplementation(async (_, flights: CreateFlight[]) =>
      flights.map(({ passengers }, index) => ({
        id: 100 + index,
        passengerIds: passengers.map((_, place) => 1000 + index * 10 + place),
      })),
    );
});

describe('an import, checked and then saved', () => {
  it('tells new, repeated and known flights apart, in the order of the file', async () => {
    mocks.stored = [stored()];
    expect(
      await outcomes([
        flight({ flightNumber: 'SK2' }),
        flight(),
        flight({ flightNumber: 'SK2' }),
      ]),
    ).toEqual(['new', 'known', 'repeated']);
  });

  it('saves everything when it should not compare', async () => {
    mocks.stored = [stored()];
    expect(await outcomes([flight(), flight()], { dedupe: false })).toEqual([
      'new',
      'new',
    ]);
  });

  it('keeps look-alikes that nothing says are the same flight', async () => {
    const trip = flight({ flightNumber: null, datePrecision: 'year' });
    mocks.stored = [stored({ flightNumber: null, datePrecision: 'year' })];
    expect(await outcomes([trip, { ...trip }])).toEqual(['known', 'new']);
  });

  it('completes a flight that misses its airline', async () => {
    mocks.stored = [stored({ airline: null })];
    expect(await outcomes([flight()])).toEqual(['completed']);
    expect(
      await outcomes([flight()], {
        authorization: allowed('flight.import.own'),
      }),
    ).toEqual(['known']);
  });

  it('completes a flight that misses its track, and keeps one it has', async () => {
    mocks.stored = [stored()];
    expect(await outcomes([flight({ track })])).toEqual(['completed']);
    // Its distance can be unknown, so only the track itself says it's there.
    mocks.tracked = [{ flightId: 5 }];
    expect(await outcomes([flight({ track })])).toEqual(['known']);
  });

  it('adds missing passengers only to a flight of someone else, or when restoring', async () => {
    const withAnna = flight({
      passengers: [passenger('me'), passenger('Anna')],
    });
    mocks.stored = [stored()];
    expect(await outcomes([withAnna])).toEqual(['known']);
    expect(
      await outcomes([withAnna], {
        authorization: allowed('flight.import.any'),
        mode: 'restore',
      }),
    ).toEqual(['completed']);
  });

  it('adds the importer to a flight of theirs that they are not on', async () => {
    // Nobody sees such a flight in a personal import unless the query lets it.
    mocks.stored = [stored({ passengers: [passenger('Anna', { id: 51 })] })];
    expect(await outcomes([flight()])).toEqual(['completed']);
  });

  it('compares with the own flights, and with all of them to restore', async () => {
    await outcomes([flight()]);
    expect(new Set(mocks.listed.mock.calls.flat())).toEqual(new Set(['me']));
    mocks.listed.mockClear();
    mocks.created.mockClear();
    const authorization = allowed('flight.import.any');
    await outcomes([flight()], { authorization, mode: 'restore' });
    expect(new Set(mocks.listed.mock.calls.flat())).toEqual(
      new Set([undefined]),
    );
  });

  it('completes empty custom fields, and keeps those with a value', async () => {
    mocks.stored = [stored()];
    const night = flight({ customFields: { night: 93 } });
    expect(await outcomes([night])).toEqual(['completed']);
    mocks.values = [{ entityType: 'flight', entityId: '5', key: 'night' }];
    expect(await outcomes([night])).toEqual(['known']);
  });
});

describe('a custom field the import would refuse', () => {
  const check = (...flights: CreateFlight[]) =>
    checkManyFlights(flights, me, { dedupe: true, mode: 'personal' });
  const refused = {
    outcome: 'refused',
    problem: expect.stringContaining('must be a duration'),
  };
  const broken = (values: object = {}) =>
    flight({ customFields: { night: 'n/a' }, ...values });

  it('is refused in the check with the reason saving gives', async () => {
    const [answer] = await check(broken());
    expect(answer).toEqual(refused);
    await expect(createManyFlights([broken()], me)).rejects.toThrow(
      answer!.problem!,
    );
  });

  it('is refused on a flight that is there already, unless it is left alone', async () => {
    mocks.stored = [stored()];
    expect(await check(broken())).toEqual([refused]);
    expect(
      await checkManyFlights([broken()], allowed('flight.import.own'), {
        dedupe: true,
        mode: 'personal',
      }),
    ).toEqual([{ outcome: 'known' }]);
  });

  it('is refused on a passenger that is added to a flight', async () => {
    mocks.stored = [stored()];
    const anna = passenger('Anna', { customFields: { night: 'n/a' } });
    const withAnna = flight({ passengers: [passenger('me'), anna] });
    const [answer] = await checkManyFlights(
      [withAnna],
      allowed('flight.import.any'),
      { dedupe: true, mode: 'restore' },
    );
    expect(answer).toEqual(refused);
  });

  it('makes room for the flight that repeated it', async () => {
    expect(await check(broken(), flight())).toEqual([
      refused,
      { outcome: 'new' },
    ]);
  });
});

describe('a flight that cannot be stored', () => {
  const personal = { dedupe: true, mode: 'personal' } as const;
  const anna = passenger('Anna');

  it.each([
    [
      'the same guest twice',
      { passengers: [passenger('me'), anna, anna] },
      'It has two guests named Anna',
    ],
    [
      'the same account twice',
      { passengers: [passenger('me'), passenger('me')] },
      'The same person is on it twice',
    ],
    ['a duration of centuries', { duration: 57_000_000_000 }, 'too long'],
    ['a character without a place', { note: 'a\0b' }, "can't be stored"],
  ])('with %s is refused by both', async (_, values, problem) => {
    const broken = flight(values);
    const [check] = await checkManyFlights([broken], me, personal);
    expect(check).toMatchObject({ outcome: 'refused' });
    expect(check!.problem).toContain(problem);
    await expect(createManyFlights([broken], me)).rejects.toThrow(
      check!.problem!,
    );
    expect(mocks.created).not.toHaveBeenCalled();
  });

  it('is fine when it is in AirTrail already', async () => {
    mocks.stored = [stored()];
    const twice = flight({ passengers: [passenger('me'), anna, anna] });
    expect(await outcomes([twice])).toEqual(['known']);
  });

  it('can have several passengers nobody named', async () => {
    const nobody = { userId: null, guestName: null };
    const passengers = [passenger('me'), nobody, nobody];
    expect(await outcomes([flight({ passengers })])).toEqual(['new']);
  });
});
