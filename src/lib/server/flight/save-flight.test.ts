import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { ApiScope } from '#lib/api/v1/scopes.ts';
import type { Permission } from '#lib/authorization/permissions.ts';
import type { CreateFlight } from '#lib/db/types.ts';
import { AuthorizationError } from '#lib/server/authorization/authorize.ts';
import type { AuthorizationContext } from '#lib/server/authorization/context.ts';
import type { FlightTrackInput } from '#lib/track/schema.ts';

const mocks = vi.hoisted(() => ({
  getFlightPrimitive: vi.fn(),
  flightOwnership: vi.fn(),
  createFlightPrimitiveWithConnection: vi.fn(),
  updateFlightPrimitiveWithConnection: vi.fn(),
  createManyFlightsPrimitive: vi.fn(),
  upsertFlightTrackPrimitiveWithConnection: vi.fn(),
  existingFlights: [] as unknown[],
  storedTrack: undefined as object | undefined,
  updates: [] as unknown[][],
  events: [] as string[],
}));

/** Records `updateTable(...).set(...).where(...)` calls as `[set, ...wheres]`. */
const recordingTrx = () => {
  const query = {
    set: (value: unknown) => (mocks.updates.push([value]), query),
    where: (...args: unknown[]) => (mocks.updates.at(-1)!.push(args), query),
    execute: async () => [],
    executeTakeFirst: async () => ({ numUpdatedRows: 1n }),
  };
  const lock = {
    select: () => lock,
    where: () => lock,
    forUpdate: () => (mocks.events.push('lock'), lock),
    executeTakeFirst: async () => ({ id: 1 }),
  };
  const track = {
    select: () => track,
    where: () => track,
    executeTakeFirst: async () => mocks.storedTrack,
  };
  return {
    updateTable: () => query,
    selectFrom: (table: string) => (table === 'flightTrack' ? track : lock),
  };
};

vi.mock('#lib/db/index.ts', () => ({
  db: {
    transaction: () => ({
      execute: (run: (trx: object) => unknown) => run(recordingTrx()),
    }),
  },
}));

vi.mock('#lib/db/queries.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('#lib/db/queries.ts')>()),
  getFlightPrimitive: mocks.getFlightPrimitive,
  createFlightPrimitiveWithConnection:
    mocks.createFlightPrimitiveWithConnection,
  updateFlightPrimitiveWithConnection:
    mocks.updateFlightPrimitiveWithConnection,
  createManyFlightsPrimitive: mocks.createManyFlightsPrimitive,
  upsertFlightTrackPrimitiveWithConnection:
    mocks.upsertFlightTrackPrimitiveWithConnection,
  listFlightBaseQuery: () => {
    const query = {
      where: () => query,
      execute: async () => mocks.existingFlights,
    };
    return query;
  },
}));

vi.mock('#lib/server/authorization/flight.ts', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('#lib/server/authorization/flight.ts')
  >()),
  flightOwnership: mocks.flightOwnership,
}));

vi.mock('#lib/server/utils/custom-fields.ts', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('#lib/server/utils/custom-fields.ts')
  >()),
  prepareEntityCustomFieldPlan: async () => ({
    entityType: 'flight',
    definitions: [],
    entities: [],
  }),
  validateEntityCustomFieldPlan: () => {},
  persistEntityCustomFieldPlan: async () => {},
}));

const { createManyFlights } = await import('./import-flights');
const { saveFlightAggregate, validateAndSaveFlight } =
  await import('./save-flight');
const {
  fillFlightTimesFromTrackWithConnection,
  planTrackTimes,
  withTrackEventTimes,
} = await import('./track-times');

const role = (...permissions: Permission[]): AuthorizationContext => ({
  userId: 'me',
  isOwner: false,
  roleId: 'role',
  roleName: 'Role',
  roleAssignmentSource: 'local',
  permissions: new Set(permissions),
});

/** A writer whose credential holds `granted`, recording every scope checked. */
const writer = (
  authorization: AuthorizationContext,
  granted: ApiScope[] | 'all' = 'all',
) => {
  const checked: ApiScope[] = [];
  return {
    checked,
    authorization,
    requireScope: (scope: ApiScope) => {
      checked.push(scope);
      if (granted !== 'all' && !granted.includes(scope))
        throw new Error(`missing ${scope}`);
    },
  };
};

const passenger = (userId: string | null, id?: number) => ({
  ...(id === undefined ? {} : { id }),
  userId,
  guestName: userId ? null : 'Guest',
  seat: null,
  seatNumber: null,
  seatClass: null,
  flightReason: null,
});

const values = (
  passengers: ReturnType<typeof passenger>[],
  extra: Partial<CreateFlight> = {},
) => ({ passengers, ...extra }) as unknown as CreateFlight;

const importer = role('flight.import.own', 'flight.update.own');

const create = (w: ReturnType<typeof writer>, flight: CreateFlight) =>
  saveFlightAggregate(w, { id: null, values: flight, customFields: {} });
const update = (w: ReturnType<typeof writer>, flight: CreateFlight) =>
  saveFlightAggregate(w, { id: 1, values: flight, customFields: {} });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.existingFlights = [];
  mocks.storedTrack = undefined;
  mocks.updates = [];
  mocks.events = [];
  mocks.createFlightPrimitiveWithConnection.mockResolvedValue({
    flightId: 7,
    passengers: [],
  });
  mocks.updateFlightPrimitiveWithConnection.mockResolvedValue([]);
  mocks.getFlightPrimitive.mockResolvedValue({
    id: 1,
    passengers: [passenger('me', 10)],
  });
  mocks.flightOwnership.mockImplementation(async () => {
    mocks.events.push('ownership');
    return 'own';
  });
});

describe('times in the wrong order', () => {
  const backwards = values([passenger('me')], {
    departure: '2025-06-15T12:00:00.000Z',
    arrival: '2025-06-15T10:00:00.000Z',
  });

  it.each([
    ['created', create, 'flight.create.own'],
    ['updated', update, 'flight.update.own'],
  ] as const)(
    'are refused on a flight being %s',
    async (_, save, permission) => {
      await expect(save(writer(role(permission)), backwards)).rejects.toThrow(
        'Arrival must be after departure',
      );
      expect(mocks.createFlightPrimitiveWithConnection).not.toHaveBeenCalled();
      expect(mocks.updateFlightPrimitiveWithConnection).not.toHaveBeenCalled();
    },
  );
});

describe('creating a flight', () => {
  it('needs only create.own for a flight with just the caller', async () => {
    const w = writer(role('flight.create.own'));
    await expect(create(w, values([passenger('me')]))).resolves.toBe(7);
    expect(w.checked).toEqual(['flight.create.own']);
  });

  it('needs the passenger scope for a second passenger', async () => {
    const w = writer(
      role('flight.create.own', 'flight.passengers.manage.own'),
      ['flight.create.own'],
    );
    await expect(
      create(w, values([passenger('me'), passenger('other')])),
    ).rejects.toThrow('missing flight.passengers.manage.own');
    expect(mocks.createFlightPrimitiveWithConnection).not.toHaveBeenCalled();
  });

  it('needs the .any scopes for a flight without the caller', async () => {
    const w = writer(role('flight.create.any', 'flight.passengers.manage.any'));
    await create(w, values([passenger('a'), passenger('b')]));
    expect(w.checked).toEqual([
      'flight.create.any',
      'flight.passengers.manage.any',
    ]);
  });

  it('refuses a role that cannot create before checking the credential', async () => {
    const w = writer(role('flight.read.own'));
    await expect(create(w, values([passenger('me')]))).rejects.toBeInstanceOf(
      AuthorizationError,
    );
    expect(w.checked).toEqual([]);
  });

  it('treats a track in the payload, even null, as a track write', async () => {
    const w = writer(role('flight.create.own'), ['flight.create.own']);
    await expect(
      create(w, values([passenger('me')], { track: null })),
    ).rejects.toThrow('missing tracks.write');
  });
});

describe('updating a flight', () => {
  it('reports a missing flight as not found', async () => {
    mocks.getFlightPrimitive.mockResolvedValue(undefined);
    const w = writer(role('flight.update.any'));
    await expect(
      update(w, values([passenger('me', 10)])),
    ).rejects.toMatchObject({ status: 404 });
  });

  it("masks someone else's flight as not found for an own-only role", async () => {
    mocks.flightOwnership.mockResolvedValue('any');
    const w = writer(role('flight.update.own'));
    await expect(
      update(w, values([passenger('me', 10)])),
    ).rejects.toMatchObject({ status: 404 });
    expect(w.checked).toEqual([]);
  });

  it('needs no passenger scope when passengers are unchanged', async () => {
    const w = writer(role('flight.update.own'));
    await expect(update(w, values([passenger('me', 10)]))).resolves.toBe(1);
    expect(w.checked).toEqual(['flight.update.own']);
  });

  it('needs the passenger scope when passengers change', async () => {
    const w = writer(
      role('flight.update.own', 'flight.passengers.manage.own'),
      ['flight.update.own'],
    );
    await expect(
      update(w, values([passenger('me', 10), passenger('other')])),
    ).rejects.toThrow('missing flight.passengers.manage.own');
    expect(mocks.updateFlightPrimitiveWithConnection).not.toHaveBeenCalled();
  });

  it('locks the flight before checking participation', async () => {
    const w = writer(role('flight.update.own'));
    await update(w, values([passenger('me', 10)]));
    expect(mocks.events).toEqual(['lock', 'ownership']);
  });

  it('masks a passenger change the role cannot make as not found', async () => {
    const w = writer(role('flight.update.own'));
    await expect(
      update(w, values([passenger('me', 10), passenger('other')])),
    ).rejects.toMatchObject({ status: 404 });
  });
});

describe('the duration of a flight saved from the form', () => {
  const route = { from: { id: 1 }, to: { id: 2 } };
  const savedDuration = async (
    stored: object,
    submitted: object = route,
    durationEstimated = true,
  ) => {
    mocks.getFlightPrimitive.mockResolvedValue({
      id: 1,
      departure: null,
      arrival: null,
      duration: 12_300,
      passengers: [passenger('me', 10)],
      ...route,
      ...stored,
    });
    await saveFlightAggregate(writer(role('flight.update.own')), {
      id: 1,
      customFields: {},
      durationEstimated,
      values: values([passenger('me', 10)], {
        duration: 26_574,
        ...submitted,
      } as Partial<CreateFlight>),
    });
    return mocks.updateFlightPrimitiveWithConnection.mock.calls[0]![2].duration;
  };

  it('stays as stored when the form can only estimate it', async () => {
    expect(await savedDuration({})).toBe(12_300);
  });

  it('is estimated again for another route', async () => {
    expect(await savedDuration({}, { from: { id: 1 }, to: { id: 3 } })).toBe(
      26_574,
    );
  });

  it('is estimated when none is stored', async () => {
    expect(await savedDuration({ duration: null })).toBe(26_574);
  });

  it('is not kept from times that were removed', async () => {
    const times = {
      departure: '2024-03-05T07:00:00.000Z',
      arrival: '2024-03-05T10:25:00.000Z',
    };
    expect(await savedDuration(times)).toBe(26_574);
  });

  it('follows the times when both are given', async () => {
    expect(await savedDuration({}, route, false)).toBe(26_574);
  });
});

describe('takeoff and landing times from a written track', () => {
  // Takeoff at 07:00:30 UTC, landing at 08:59:45 UTC.
  const track: FlightTrackInput = {
    sourceFormat: 'kml',
    sourceName: null,
    coordinates: [
      [0, 0, 0],
      [0, 0, 10],
      [0, 0, 10],
      [0, 0, 0],
    ],
    times: [25170, 25230, 32370, 32385],
  };
  const flight = (extra: Partial<CreateFlight> = {}) =>
    values([passenger('me')], {
      datePrecision: 'day',
      from: { tz: 'UTC' },
      to: { tz: 'UTC' },
      departureScheduled: '1970-01-01T07:00:00.000Z',
      takeoffActual: null,
      landingActual: null,
      track,
      ...extra,
    } as unknown as Partial<CreateFlight>);

  it('fills empty times on API, MCP and import writes', () => {
    expect(withTrackEventTimes(flight())).toMatchObject({
      takeoffActual: '1970-01-01T07:00:00.000Z',
      landingActual: '1970-01-01T08:59:00.000Z',
    });
  });

  it('never overwrites a time in the payload', () => {
    expect(
      withTrackEventTimes(flight({ landingActual: '1970-01-01T09:01:00Z' })),
    ).toMatchObject({
      takeoffActual: '1970-01-01T07:00:00.000Z',
      landingActual: '1970-01-01T09:01:00Z',
    });
  });

  it('leaves a payload without a track alone', () => {
    const input = flight({ track: undefined });
    expect(withTrackEventTimes(input)).toBe(input);
  });

  it('does not fill on the save path the web form uses', async () => {
    const airport = { id: 1, tz: 'UTC', lat: 0, lon: 0 };
    const result = await validateAndSaveFlight(
      writer(role('flight.create.own')),
      {
        from: airport,
        to: airport,
        datePrecision: 'day',
        departure: '1970-01-01T00:00:00.000Z',
        departureTime: '07:00',
        passengers: [passenger('me')],
        customFields: {},
        track,
      } as unknown as Parameters<typeof validateAndSaveFlight>[1],
    );
    expect(result).toMatchObject({ success: true });
    expect(mocks.createFlightPrimitiveWithConnection).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ takeoffActual: null, landingActual: null }),
    );
  });

  it('fills only the empty sides of a stored flight', async () => {
    mocks.getFlightPrimitive.mockResolvedValue(
      flight({ landingActual: '1970-01-01T09:01:00.000Z' }),
    );
    const trx = recordingTrx() as unknown as Parameters<
      typeof fillFlightTimesFromTrackWithConnection
    >[0];
    await fillFlightTimesFromTrackWithConnection(trx, 1, track);
    expect(mocks.updates).toEqual([
      [
        { takeoffActual: '1970-01-01T07:00:00.000Z' },
        ['id', '=', 1],
        ['takeoffActual', 'is', null],
      ],
    ]);
  });

  it('reports what it filled and what it kept', async () => {
    mocks.getFlightPrimitive.mockResolvedValue(
      flight({ landingActual: '1970-01-01T09:01:00.000Z' }),
    );
    const trx = recordingTrx() as unknown as Parameters<
      typeof fillFlightTimesFromTrackWithConnection
    >[0];
    expect(await fillFlightTimesFromTrackWithConnection(trx, 1, track)).toEqual(
      {
        takeoffActual: {
          current: null,
          proposed: '1970-01-01T07:00:00.000Z',
          action: 'filled',
        },
        landingActual: {
          current: '1970-01-01T09:01:00.000Z',
          proposed: '1970-01-01T08:59:00.000Z',
          action: 'kept',
        },
      },
    );
  });

  it('replaces a stored time listed in overwrite, without the empty check', async () => {
    mocks.getFlightPrimitive.mockResolvedValue(
      flight({
        takeoffActual: '1970-01-01T07:00:00.000Z',
        landingActual: '1970-01-01T09:01:00.000Z',
      }),
    );
    const trx = recordingTrx() as unknown as Parameters<
      typeof fillFlightTimesFromTrackWithConnection
    >[0];
    const report = await fillFlightTimesFromTrackWithConnection(
      trx,
      1,
      track,
      {},
      ['takeoffActual', 'landingActual'],
    );
    expect(mocks.updates).toEqual([
      [{ landingActual: '1970-01-01T08:59:00.000Z' }, ['id', '=', 1]],
    ]);
    expect(report.takeoffActual?.action).toBe('unchanged');
    expect(report.landingActual?.action).toBe('overwritten');
  });

  it('reports a side the track could not give a time for', () => {
    const { values, report } = planTrackTimes(
      { ...track, times: undefined },
      flight(),
    );
    expect(values).toEqual({});
    expect(report.takeoffActual).toEqual({
      current: null,
      proposed: null,
      action: 'skipped',
      reason: 'no-times',
    });
  });

  it('reports a track far from the flight as a mismatch', () => {
    const { report } = planTrackTimes(
      track,
      flight({ departureScheduled: '1970-01-03T07:00:00.000Z' }),
    );
    expect(report.landingActual).toMatchObject({
      action: 'skipped',
      reason: 'mismatch',
    });
  });

  it('skips an overwrite that would put the landing before the takeoff', () => {
    const { values, report } = planTrackTimes(
      track,
      flight({ takeoffActual: '1970-01-01T09:30:00.000Z' }),
      ['landingActual'],
    );
    expect(values).toEqual({});
    expect(report.takeoffActual?.action).toBe('kept');
    expect(report.landingActual).toMatchObject({
      action: 'skipped',
      reason: 'order',
    });
  });

  it('fills nothing that would put the landing before the takeoff', () => {
    expect(
      withTrackEventTimes(flight({ takeoffActual: '1970-01-01T09:30:00Z' })),
    ).toMatchObject({
      takeoffActual: '1970-01-01T09:30:00Z',
      landingActual: null,
    });
  });

  it('fills imported flights, with or without deduplication', async () => {
    for (const dedupe of [false, true]) {
      mocks.createManyFlightsPrimitive.mockClear();
      await createManyFlights(
        [flight({ date: '1970-01-01', from: { id: 1, tz: 'UTC' } })],
        importer,
        dedupe,
      );
      expect(mocks.createManyFlightsPrimitive).toHaveBeenCalledWith(
        expect.anything(),
        [
          expect.objectContaining({
            takeoffActual: '1970-01-01T07:00:00.000Z',
            landingActual: '1970-01-01T08:59:00.000Z',
          }),
        ],
      );
    }
  });

  it('fills an existing flight that an import attaches a track to', async () => {
    const existing = flight({
      id: 5,
      date: '1970-01-01',
      from: { id: 1, tz: 'UTC' },
      to: { id: 2, tz: 'UTC' },
      track: undefined,
      passengers: [passenger('me', 10)],
    } as Partial<CreateFlight>);
    mocks.existingFlights = [existing];
    mocks.getFlightPrimitive.mockResolvedValue(existing);
    await createManyFlights(
      [
        flight({
          date: '1970-01-01',
          from: { id: 1, tz: 'UTC' },
          to: { id: 2, tz: 'UTC' },
        }),
      ],
      importer,
    );
    expect(mocks.createManyFlightsPrimitive).not.toHaveBeenCalled();
    expect(mocks.upsertFlightTrackPrimitiveWithConnection).toHaveBeenCalledWith(
      expect.anything(),
      5,
      track,
    );
    expect(mocks.updates).toEqual([
      [
        { takeoffActual: '1970-01-01T07:00:00.000Z' },
        ['id', '=', 5],
        ['takeoffActual', 'is', null],
      ],
      [
        { landingActual: '1970-01-01T08:59:00.000Z' },
        ['id', '=', 5],
        ['landingActual', 'is', null],
      ],
    ]);
  });

  it('keeps the track a flight already has', async () => {
    const existing = flight({
      id: 5,
      date: '1970-01-01',
      from: { id: 1, tz: 'UTC' },
      to: { id: 2, tz: 'UTC' },
      track: undefined,
      passengers: [passenger('me', 10)],
    } as Partial<CreateFlight>);
    mocks.existingFlights = [existing];
    mocks.storedTrack = { flightId: 5 };
    await createManyFlights(
      [
        flight({
          date: '1970-01-01',
          from: { id: 1, tz: 'UTC' },
          to: { id: 2, tz: 'UTC' },
        }),
      ],
      importer,
    );
    expect(mocks.createManyFlightsPrimitive).not.toHaveBeenCalled();
    expect(
      mocks.upsertFlightTrackPrimitiveWithConnection,
    ).not.toHaveBeenCalled();
    expect(mocks.updates).toEqual([]);
  });

  it('leaves a side alone when the imported record has a time for it', async () => {
    const existing = flight({
      id: 5,
      date: '1970-01-01',
      from: { id: 1, tz: 'UTC' },
      to: { id: 2, tz: 'UTC' },
      track: undefined,
      passengers: [passenger('me', 10)],
    } as Partial<CreateFlight>);
    mocks.existingFlights = [existing];
    mocks.getFlightPrimitive.mockResolvedValue(existing);
    await createManyFlights(
      [
        flight({
          date: '1970-01-01',
          from: { id: 1, tz: 'UTC' },
          to: { id: 2, tz: 'UTC' },
          takeoffActual: '1970-01-01T07:12:00.000Z',
        }),
      ],
      importer,
    );
    expect(mocks.updates).toEqual([
      [
        { landingActual: '1970-01-01T08:59:00.000Z' },
        ['id', '=', 5],
        ['landingActual', 'is', null],
      ],
    ]);
  });

  it('deduplicates without enriching a flight the importer cannot edit', async () => {
    const existing = flight({
      id: 5,
      date: '1970-01-01',
      from: { id: 1, tz: 'UTC' },
      to: { id: 2, tz: 'UTC' },
      track: undefined,
      airline: null,
      passengers: [passenger('me', 10)],
    } as Partial<CreateFlight>);
    mocks.existingFlights = [existing];
    const result = await createManyFlights(
      [
        flight({
          date: '1970-01-01',
          from: { id: 1, tz: 'UTC' },
          to: { id: 2, tz: 'UTC' },
          airline: { id: 3 },
        } as Partial<CreateFlight>),
      ],
      role('flight.import.own'),
    );
    expect(result).toEqual({
      insertedFlights: 0,
      updatedFlights: 0,
      attachedPassengers: 0,
    });
    expect(mocks.createManyFlightsPrimitive).not.toHaveBeenCalled();
    expect(
      mocks.upsertFlightTrackPrimitiveWithConnection,
    ).not.toHaveBeenCalled();
    expect(mocks.updates).toEqual([]);
  });
});
