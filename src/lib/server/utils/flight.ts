import type { TZDate } from '@date-fns/tz';
import { differenceInSeconds, isBefore, parseISO } from 'date-fns';
import { type Insertable, sql } from 'kysely';
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';

import { db } from '#lib/db/index.ts';
import {
  createFlightPrimitive,
  createFlightPrimitiveWithConnection,
  createManyFlightsPrimitive,
  getFlightPrimitive,
  listAllFlightsPrimitive,
  listFlightBaseQuery,
  listFlightPrimitive,
  listGuestNamesPrimitive,
  PassengerResolutionError,
  resolveFlightPassengerChanges,
  updateFlightPrimitive,
  updateFlightPrimitiveWithConnection,
  upsertFlightTrackPrimitiveWithConnection,
} from '#lib/db/queries.ts';
import type { DB } from '#lib/db/schema';
import type {
  CreateFlight,
  DatabaseConnection,
  Flight,
} from '#lib/db/types.ts';
import type { ResolvedFlightScope } from '#lib/flight-scope.ts';
import type { FlightTrackPayload } from '#lib/track/schema.ts';
import {
  resolveStoredTrackEventTimes,
  type StoredEventFlight,
  type TrackEventSkipReason,
} from '#lib/track/event-times.ts';
import { planFill } from '#lib/merge/fill-plan.ts';
import {
  TRACK_FILL_FIELDS,
  type FillReport,
  type TrackFillField,
} from '#lib/api/v1/fill-report.ts';
import { AuthorizationError } from '#lib/server/authorization/authorize.ts';
import type { AuthorizationContext } from '#lib/server/authorization/context.ts';
import {
  canAccessResolvedOwnership,
  canCreateFlight,
  flightOwnership,
} from '#lib/server/authorization/flight.ts';
import { flightScope, type ApiScope } from '#lib/api/v1/scopes.ts';
import {
  CustomFieldValidationError,
  persistEntityCustomFieldPlan,
  prepareEntityCustomFieldPlan,
  validateEntityCustomFieldPlan,
  type EntityCustomFieldPlan,
} from '#lib/server/utils/custom-fields.ts';
import {
  getMissingFlightReferenceUpdate,
  getMissingImportPassengers,
  type MissingFlightReferenceUpdate,
  type FlightImportMode,
} from '#lib/server/utils/flight-import.ts';
import { distanceBetween } from '#lib/utils/index.ts';
import {
  estimateFlightDuration,
  isBeforeEpoch,
  mergeTimeWithDate,
  parseLocalISO,
  toUtc,
} from '#lib/utils/datetime/index.ts';
import type { ErrorActionResult } from '#lib/utils/forms.ts';
import type { flightSchema } from '#lib/zod/flight.ts';

const assertDateOrder = (
  start: Date | null | undefined,
  end: Date | null | undefined,
): boolean => {
  if (!start || !end) return true;
  return !isBefore(end, start);
};

type PassengerRecord = Pick<
  CreateFlight['passengers'][number],
  | 'id'
  | 'userId'
  | 'guestName'
  | 'seat'
  | 'seatNumber'
  | 'seatClass'
  | 'flightReason'
>;
type ExistingPassengerRecord = PassengerRecord & { id: number };

const canonicalPassengerRecords = (passengers: readonly PassengerRecord[]) =>
  passengers
    .map((passenger) => [
      passenger.id ?? null,
      passenger.userId,
      passenger.guestName,
      passenger.seat,
      passenger.seatNumber,
      passenger.seatClass,
      passenger.flightReason,
    ])
    .sort((left, right) => {
      const leftId = left[0];
      const rightId = right[0];
      if (typeof leftId === 'number' && typeof rightId === 'number') {
        return leftId - rightId;
      }
      if (typeof leftId === 'number') return -1;
      if (typeof rightId === 'number') return 1;
      return String(left[1] ?? left[2]).localeCompare(
        String(right[1] ?? right[2]),
      );
    });

export const passengerRecordsChanged = (
  existing: readonly ExistingPassengerRecord[],
  incoming: readonly PassengerRecord[],
) => {
  const resolvedIncoming = resolveFlightPassengerChanges(
    [...existing],
    [...incoming],
  ).resolved.map(({ passenger, existing: resolvedExisting }) => ({
    ...passenger,
    id: resolvedExisting?.id ?? passenger.id,
  }));
  return !isDeepStrictEqual(
    canonicalPassengerRecords(existing),
    canonicalPassengerRecords(resolvedIncoming),
  );
};

export const validateFlightDates = (flight: CreateFlight): string | null => {
  const pairs: [string | null, string | null, string][] = [
    [flight.departure, flight.arrival, 'Arrival must be after departure'],
    [
      flight.departureScheduled,
      flight.arrivalScheduled,
      'Scheduled arrival must be after scheduled departure',
    ],
    [
      flight.takeoffScheduled,
      flight.landingScheduled,
      'Scheduled landing must be after scheduled takeoff',
    ],
    [
      flight.takeoffActual,
      flight.landingActual,
      'Actual landing must be after actual takeoff',
    ],
  ];

  for (const [start, end, message] of pairs) {
    if (
      !assertDateOrder(
        start ? parseISO(start) : null,
        end ? parseISO(end) : null,
      )
    ) {
      return message;
    }
  }

  return null;
};

export const listFlightsQuery = (userId: string) => {
  return listFlightBaseQuery(db, userId);
};

export const listFlights = async (userId: string) => {
  return await listFlightPrimitive(db, userId);
};

export const listAllFlights = async () => {
  return await listAllFlightsPrimitive(db);
};

export const listGuestNames = async (userId: string) => {
  return await listGuestNamesPrimitive(db, userId);
};

export const listFlightsInScope = async (scope: ResolvedFlightScope) =>
  scope.scope === 'all'
    ? await listAllFlights()
    : await listFlights(scope.userId);

export const getFlight = async (id: number) => {
  return await getFlightPrimitive(db, id);
};

export const createFlight = async (data: CreateFlight) => {
  return await createFlightPrimitive(db, data);
};

type RunwayTimes = Pick<
  Partial<CreateFlight>,
  'takeoffActual' | 'landingActual'
>;

/** Why a track gave no value for a side. */
export type TrackTimeSkipReason =
  | TrackEventSkipReason
  /** Writing it would put the landing before the takeoff. */
  | 'order';

export type TrackTimesPlan = {
  /** The times to write, as UTC ISO strings. */
  values: RunwayTimes;
  report: FillReport<TrackFillField>;
};

/*
 * What a track does to a flight's takeoff and landing times. Empty ones are
 * filled, and stored ones are replaced only when listed in `overwrite`.
 * Nothing is written when it would put the landing before the takeoff.
 */
export const planTrackTimes = (
  track: FlightTrackPayload,
  flight: StoredEventFlight,
  overwrite: readonly TrackFillField[] = [],
): TrackTimesPlan => {
  const detected = resolveStoredTrackEventTimes(track, flight);
  const { report, writes } = planFill(
    TRACK_FILL_FIELDS.map((field) => {
      const event = detected[field];
      return {
        field,
        kind: 'time' as const,
        current: flight[field],
        proposed: event.at && new Date(event.at).toISOString(),
        skipReason: event.reason ?? undefined,
      };
    }),
    { overwrite, ordered: [['takeoffActual', 'landingActual']] },
  );
  const values: RunwayTimes = {};
  for (const field of writes) values[field] = report[field]!.proposed!;
  return { values, report };
};

/*
 * The takeoff and landing times a track fills on a flight: only the empty
 * ones, as UTC ISO strings, and neither when it would put the landing before
 * the takeoff.
 */
export const trackTimesToFill = (
  track: FlightTrackPayload,
  flight: StoredEventFlight,
): RunwayTimes => planTrackTimes(track, flight).values;

/*
 * Fills empty takeoff and landing times from the track being written, as the
 * upload dialog does. For API, MCP and import writes only: the web form runs
 * the detection itself, and a time the user cleared there must stay cleared.
 */
export const withTrackEventTimes = (values: CreateFlight): CreateFlight =>
  values.track
    ? { ...values, ...trackTimesToFill(values.track, values) }
    : values;

/**
 * Fills an existing flight's empty takeoff and landing times from a track,
 * leaving a side alone when `sent` has a time for it, and replaces the stored
 * times listed in `overwrite`. Returns what it did with each side.
 */
export const fillFlightTimesFromTrackWithConnection = async (
  trx: DatabaseConnection,
  flightId: number,
  track: FlightTrackPayload,
  sent: RunwayTimes = {},
  overwrite: readonly TrackFillField[] = [],
): Promise<FillReport<TrackFillField>> => {
  const flight = await getFlightPrimitive(trx, flightId);
  if (!flight) return {};
  const { values, report } = planTrackTimes(
    track,
    {
      ...flight,
      takeoffActual: flight.takeoffActual ?? sent.takeoffActual ?? null,
      landingActual: flight.landingActual ?? sent.landingActual ?? null,
    },
    overwrite,
  );
  for (const column of TRACK_FILL_FIELDS) {
    const value = values[column];
    const entry = report[column];
    if (!value || !entry) continue;
    let query = trx
      .updateTable('flight')
      .set({ [column]: value })
      .where('id', '=', flightId);
    // The null check keeps a value written after the flight was read.
    if (entry.action === 'filled') query = query.where(column, 'is', null);
    const result = await query.executeTakeFirst();
    if (result.numUpdatedRows === 0n) {
      report[column] = { ...entry, action: 'kept' };
    }
  }
  return report;
};

type FlightAggregatePlan = {
  flightPlan: EntityCustomFieldPlan;
  passengerPlan: EntityCustomFieldPlan;
  /** True when the passenger set or any passenger's custom fields changed. */
  passengersChanged: boolean;
};

/** Custom-field plans and the passenger-change decision. `existing` is null for a create. */
export const planFlightAggregate = async (
  trx: DatabaseConnection,
  {
    existing,
    values,
    customFields,
  }: {
    existing: Pick<Flight, 'id' | 'passengers'> | null;
    values: CreateFlight;
    customFields: Record<string, unknown>;
  },
): Promise<FlightAggregatePlan> => {
  const passengerChanges = existing
    ? resolveFlightPassengerChanges(existing.passengers, values.passengers)
    : null;
  const passengerEntities = passengerChanges
    ? passengerChanges.resolved.map(({ passenger, existing: resolved }) => ({
        entityId: resolved ? String(resolved.id) : null,
        values: passenger.customFields,
      }))
    : values.passengers.map((passenger) => ({
        entityId: null,
        values: passenger.customFields,
      }));
  const flightPlan = await prepareEntityCustomFieldPlan(trx, {
    entityType: 'flight',
    entities: [
      { entityId: existing ? String(existing.id) : null, values: customFields },
    ],
  });
  const passengerPlan = await prepareEntityCustomFieldPlan(trx, {
    entityType: 'flight_passenger',
    entities: passengerEntities,
  });
  const passengersChanged = existing
    ? passengerRecordsChanged(existing.passengers, values.passengers) ||
      passengerPlan.entities.some(({ changed }) => changed)
    : true;
  return { flightPlan, passengerPlan, passengersChanged };
};

/*
 * Writes a planned flight aggregate -- flight row, passengers, custom fields and
 * track -- inside the caller's transaction, validating the plans first.
 * Returns the flight id.
 */
export const persistFlightAggregate = async (
  trx: DatabaseConnection,
  {
    existing,
    values,
    plan,
  }: {
    existing: Pick<Flight, 'id'> | null;
    values: CreateFlight;
    plan: FlightAggregatePlan;
  },
): Promise<number> => {
  validateEntityCustomFieldPlan(plan.flightPlan);
  if (plan.passengersChanged) validateEntityCustomFieldPlan(plan.passengerPlan);
  if (existing) {
    const persisted = await updateFlightPrimitiveWithConnection(
      trx,
      existing.id,
      values,
    );
    await persistEntityCustomFieldPlan(trx, plan.flightPlan, [
      String(existing.id),
    ]);
    if (plan.passengersChanged)
      await persistEntityCustomFieldPlan(
        trx,
        plan.passengerPlan,
        persisted.map(({ id }) => String(id)),
      );
    return existing.id;
  }
  const created = await createFlightPrimitiveWithConnection(trx, values);
  await persistEntityCustomFieldPlan(trx, plan.flightPlan, [
    String(created.flightId),
  ]);
  await persistEntityCustomFieldPlan(
    trx,
    plan.passengerPlan,
    created.passengers.map(({ id }) => String(id)),
  );
  return created.flightId;
};

/**
 * Whether a stored flight's duration says more than an estimate for the new
 * values: it was given with the flight, such as by an import, rather than
 * worked out from times, and still belongs to the same route.
 */
const hasOwnDuration = (stored: Flight, values: CreateFlight) =>
  stored.duration !== null &&
  !(stored.departure && stored.arrival) &&
  stored.from?.id === values.from?.id &&
  stored.to?.id === values.to?.id;

/**
 * Who is writing a flight: their role, and for API callers the check that their
 * credential carries a scope. Session callers have no credential to check.
 */
export type FlightWriter = {
  authorization: AuthorizationContext;
  requireScope: (scope: ApiScope) => void;
};

export const sessionFlightWriter = (
  authorization: AuthorizationContext,
): FlightWriter => ({ authorization, requireScope: () => {} });

/*
 * The authorization and write of a flight aggregate, shared by the web form,
 * the legacy API, v1 REST and MCP. Role denials throw AuthorizationError and
 * credential denials come from `writer.requireScope`, so every surface enforces
 * the same rules against the same `plan.passengersChanged` the write uses.
 */
export const saveFlightAggregate = async (
  { authorization, requireScope }: FlightWriter,
  {
    id,
    values: submitted,
    customFields,
    durationEstimated = false,
  }: {
    id: number | null;
    values: CreateFlight;
    customFields: Record<string, unknown>;
    durationEstimated?: boolean;
  },
): Promise<number> => {
  let values = submitted;
  // A null track deletes the stored one, so any track in the payload is a write.
  if (values.track !== undefined) requireScope('tracks.write');

  if (id === null) {
    const ownership = values.passengers.some(
      (passenger) => passenger.userId === authorization.userId,
    )
      ? 'own'
      : 'any';
    if (!canCreateFlight(authorization, values.passengers))
      throw new AuthorizationError(
        'The current role cannot create this flight',
      );
    requireScope(flightScope('create', ownership));
    if (values.passengers.length > 1)
      requireScope(flightScope('passengers.manage', ownership));
    return db.transaction().execute(async (trx) => {
      const plan = await planFlightAggregate(trx, {
        existing: null,
        values,
        customFields,
      });
      return persistFlightAggregate(trx, { existing: null, values, plan });
    });
  }

  return db.transaction().execute(async (trx) => {
    // Lock the row so a concurrent passenger removal commits before the
    // participation check reads, and a removed passenger can't re-add itself.
    await trx
      .selectFrom('flight')
      .select('id')
      .where('id', '=', id)
      .forUpdate()
      .executeTakeFirst();
    const existing = await getFlightPrimitive(trx, id);
    if (!existing) throw new AuthorizationError('Flight not found', 404);
    const ownership = await flightOwnership(authorization.userId, id, trx);
    if (!canAccessResolvedOwnership(authorization, 'update', ownership))
      throw new AuthorizationError('Flight not found', 404);
    requireScope(flightScope('update', ownership));

    if (durationEstimated && hasOwnDuration(existing, values)) {
      values = { ...values, duration: existing.duration };
    }

    const plan = await planFlightAggregate(trx, {
      existing,
      values,
      customFields,
    });
    if (plan.passengersChanged) {
      if (
        !canAccessResolvedOwnership(
          authorization,
          'passengers.manage',
          ownership,
        )
      )
        throw new AuthorizationError('Flight not found', 404);
      requireScope(flightScope('passengers.manage', ownership));
    }
    return persistFlightAggregate(trx, { existing, values, plan });
  });
};

type DurationAirport = { id: number; lat: number; lon: number };

/** Seconds from departure to arrival, or an estimate from the distance. */
export const flightDuration = ({
  from,
  to,
  departure,
  arrival,
}: {
  from: DurationAirport;
  to: DurationAirport;
  departure?: Date | null;
  arrival?: Date | null;
}): number | null => {
  if (departure && arrival) return differenceInSeconds(arrival, departure);
  // Between the same airport there is no distance to estimate from.
  if (from.id === to.id) return null;
  return estimateFlightDuration(
    distanceBetween(
      { lon: from.lon, lat: from.lat },
      { lon: to.lon, lat: to.lat },
    ) / 1000,
  );
};

type FlightFormValues = {
  values: CreateFlight;
  /** The form has no duration, so without both times it's only an estimate. */
  durationEstimated: boolean;
  customFields: Record<string, unknown>;
};

/** Converts a submitted flight form into the values a write stores. */
export const flightValuesFromForm = (
  data: z.infer<typeof flightSchema>,
): ErrorActionResult | FlightFormValues => {
  const pathError = (path: string, message: string): ErrorActionResult => {
    return { success: false, type: 'path', path, message };
  };

  const toCanonicalDate = (iso: string) => iso.slice(0, 10);

  const parseDateTimeField = (
    date: string | null,
    time: string | null,
    tzId: string,
    path: string,
  ) => {
    if (!date || !time) return { value: null as TZDate | null };
    try {
      return { value: mergeTimeWithDate(date, time, tzId) };
    } catch {
      return { error: pathError(path, 'Invalid time format') };
    }
  };

  const from = data.from;
  const to = data.to;

  const {
    datePrecision,
    flightNumber,
    aircraft,
    aircraftReg,
    airline,
    note,
    departureTerminal,
    departureGate,
    arrivalTerminal,
    arrivalGate,
    customFields = {},
    track,
  } = data;
  // Left undefined when a caller of the legacy save API omits it, so an
  // update keeps the stored value.
  const { manualDistance } = data;

  if (data.datePrecision !== 'day') {
    if (!data.departure) {
      return pathError('departure', 'Enter a 4-digit departure year');
    }

    const departureDate = parseISO(data.departure);
    if (isBeforeEpoch(departureDate)) {
      return pathError('departure', 'Too far in the past');
    }

    const duration = flightDuration({ from, to });

    const values = {
      from,
      to,
      duration,
      departure: data.departure,
      arrival: null,
      departureScheduled: null,
      arrivalScheduled: null,
      takeoffScheduled: null,
      takeoffActual: null,
      landingScheduled: null,
      landingActual: null,
      departureTerminal: departureTerminal ?? null,
      departureGate: departureGate ?? null,
      arrivalTerminal: arrivalTerminal ?? null,
      arrivalGate: arrivalGate ?? null,
      date: toCanonicalDate(data.departure),
      datePrecision,
      flightNumber,
      aircraft,
      aircraftReg,
      airline,
      note,
      passengers: data.passengers,
      track,
      manualDistance,
    };

    return { values, customFields, durationEstimated: true };
  }

  // Either departure or departureScheduled must be set
  if (!data.departure && !data.departureScheduled) {
    return pathError('departure', 'Select a departure date');
  }

  // Use departure if available, otherwise fall back to departureScheduled for the date field
  const primaryDepartureDate = data.departure ?? data.departureScheduled;
  const departureDate = parseISO(primaryDepartureDate!);
  if (isBeforeEpoch(departureDate)) {
    // Y2K38
    return pathError(
      data.departure ? 'departure' : 'departureScheduled',
      'Too far in the past',
    );
  }

  let departure: TZDate | undefined;
  if (data.departure) {
    try {
      departure = data.departureTime
        ? mergeTimeWithDate(data.departure, data.departureTime, from.tz)
        : undefined;
    } catch {
      return pathError('departureTime', 'Invalid time format');
    }
  }

  const departureScheduledResult = parseDateTimeField(
    data.departureScheduled,
    data.departureScheduledTime,
    from.tz,
    'departureScheduledTime',
  );
  if (departureScheduledResult.error) return departureScheduledResult.error;
  const departureScheduled = departureScheduledResult.value;

  const takeoffScheduledResult = parseDateTimeField(
    data.takeoffScheduled,
    data.takeoffScheduledTime,
    from.tz,
    'takeoffScheduledTime',
  );
  if (takeoffScheduledResult.error) return takeoffScheduledResult.error;
  const takeoffScheduled = takeoffScheduledResult.value;

  const takeoffActualResult = parseDateTimeField(
    data.takeoffActual,
    data.takeoffActualTime,
    from.tz,
    'takeoffActualTime',
  );
  if (takeoffActualResult.error) return takeoffActualResult.error;
  const takeoffActual = takeoffActualResult.value;

  const arrivalDate = data.arrival
    ? parseLocalISO(data.arrival, to.tz)
    : undefined;
  if (arrivalDate && isBeforeEpoch(arrivalDate)) {
    return pathError('arrival', 'Too far in the past');
  }
  if (arrivalDate && !data.arrivalTime) {
    return pathError('arrival', 'Cannot have arrival date without time');
  }

  if (data.arrivalTime && !data.arrival) {
    data.arrival = data.departure;
  }

  let arrival: TZDate | undefined;
  try {
    arrival =
      data.arrival && data.arrivalTime
        ? mergeTimeWithDate(data.arrival, data.arrivalTime, to.tz)
        : undefined;
  } catch {
    return pathError('arrivalTime', 'Invalid time format');
  }

  const arrivalScheduledResult = parseDateTimeField(
    data.arrivalScheduled,
    data.arrivalScheduledTime,
    to.tz,
    'arrivalScheduledTime',
  );
  if (arrivalScheduledResult.error) return arrivalScheduledResult.error;
  const arrivalScheduled = arrivalScheduledResult.value;

  const landingScheduledResult = parseDateTimeField(
    data.landingScheduled,
    data.landingScheduledTime,
    to.tz,
    'landingScheduledTime',
  );
  if (landingScheduledResult.error) return landingScheduledResult.error;
  const landingScheduled = landingScheduledResult.value;

  const landingActualResult = parseDateTimeField(
    data.landingActual,
    data.landingActualTime,
    to.tz,
    'landingActualTime',
  );
  if (landingActualResult.error) return landingActualResult.error;
  const landingActual = landingActualResult.value;

  if (!assertDateOrder(departure, arrival)) {
    return pathError('arrival', 'Arrival must be after departure');
  }

  if (!assertDateOrder(departureScheduled, arrivalScheduled)) {
    return pathError(
      'arrivalScheduled',
      'Scheduled arrival must be after scheduled departure',
    );
  }

  if (!assertDateOrder(takeoffScheduled, landingScheduled)) {
    return pathError(
      'landingScheduled',
      'Scheduled landing must be after scheduled takeoff',
    );
  }

  if (!assertDateOrder(takeoffActual, landingActual)) {
    return pathError(
      'landingActual',
      'Actual landing must be after actual takeoff',
    );
  }

  const duration = flightDuration({ from, to, departure, arrival });

  const values = {
    from,
    to,
    duration,
    departure: departure ? toUtc(departure).toISOString() : null,
    arrival: arrival ? toUtc(arrival).toISOString() : null,
    departureScheduled: departureScheduled
      ? toUtc(departureScheduled).toISOString()
      : null,
    arrivalScheduled: arrivalScheduled
      ? toUtc(arrivalScheduled).toISOString()
      : null,
    takeoffScheduled: takeoffScheduled
      ? toUtc(takeoffScheduled).toISOString()
      : null,
    takeoffActual: takeoffActual ? toUtc(takeoffActual).toISOString() : null,
    landingScheduled: landingScheduled
      ? toUtc(landingScheduled).toISOString()
      : null,
    landingActual: landingActual ? toUtc(landingActual).toISOString() : null,
    departureTerminal: departureTerminal ?? null,
    departureGate: departureGate ?? null,
    arrivalTerminal: arrivalTerminal ?? null,
    arrivalGate: arrivalGate ?? null,
    date: toCanonicalDate(primaryDepartureDate!),
    datePrecision,
    flightNumber,
    aircraft,
    aircraftReg,
    airline,
    note,
    passengers: data.passengers,
    track,
    manualDistance,
  };

  return {
    values,
    customFields,
    durationEstimated: !(departure && arrival),
  };
};

export const validateAndSaveFlight = async (
  writer: FlightWriter,
  data: z.infer<typeof flightSchema>,
): Promise<ErrorActionResult> => {
  const prepared = flightValuesFromForm(data);
  if (!('values' in prepared)) return prepared;
  const updating = Boolean(data.id);
  try {
    const id = await saveFlightAggregate(writer, {
      id: data.id ?? null,
      ...prepared,
    });
    return updating
      ? { success: true, message: 'Flight updated successfully' }
      : { success: true, message: 'Flight added', id };
  } catch (e) {
    if (e instanceof AuthorizationError) {
      return {
        success: false,
        type: 'httpError',
        status: e.status,
        message: e.message,
      };
    }
    if (
      e instanceof CustomFieldValidationError ||
      e instanceof PassengerResolutionError
    ) {
      return { success: false, type: 'error', message: e.message };
    }
    console.error('Failed to save flight', e);
    return {
      success: false,
      type: 'error',
      message: updating ? 'Failed to update flight' : 'Failed to add flight',
    };
  }
};

export const deleteFlight = async (id: number) => {
  return await db.deleteFrom('flight').where('id', '=', id).executeTakeFirst();
};

export const updateFlight = async (id: number, data: CreateFlight) => {
  return await updateFlightPrimitive(db, id, data);
};

const signature = (f: CreateFlight) => {
  const from = f.from?.id ?? null;
  const to = f.to?.id ?? null;
  return [
    f.date ?? '',
    f.datePrecision ?? 'day',
    from ?? '',
    to ?? '',
    f.flightNumber ?? '',
    f.aircraftReg ?? '',
    f.departure ?? '',
    f.arrival ?? '',
  ].join('|');
};

/**
 * Save flights produced by an importer. AirTrail backup custom fields are
 * export-only metadata and are intentionally not restored here.
 */
export const createManyFlights = async (
  data: CreateFlight[],
  authorization: AuthorizationContext,
  dedupe = true,
  mode: FlightImportMode = 'personal',
): Promise<{
  insertedFlights: number;
  updatedFlights: number;
  attachedPassengers: number;
}> => {
  const { userId } = authorization;
  if (!dedupe) {
    const insertedFlights = data.length;
    const attachedPassengers = data.reduce(
      (acc, f) => acc + (f.passengers?.length ?? 0),
      0,
    );
    await createManyFlightsPrimitive(db, data.map(withTrackEventTimes));
    return { insertedFlights, updatedFlights: 0, attachedPassengers };
  }

  // Deduplicate within incoming data
  const uniqueMap = new Map<string, CreateFlight>();
  for (const f of data) {
    const key = signature(f);
    if (!uniqueMap.has(key)) uniqueMap.set(key, f);
  }
  const uniqueFlights = Array.from(uniqueMap.values());

  if (uniqueFlights.length === 0)
    return { insertedFlights: 0, updatedFlights: 0, attachedPassengers: 0 };

  // Gather candidate filters
  const dates = new Set(uniqueFlights.map((f) => f.date));
  const froms = new Set(
    uniqueFlights.map((f) => f.from?.id).filter((id): id is number => !!id),
  );
  const tos = new Set(
    uniqueFlights.map((f) => f.to?.id).filter((id): id is number => !!id),
  );

  // Fetch existing flights for candidate space
  let existingFlights: Flight[] = [];

  if (dates.size && froms.size && tos.size) {
    const listQuery =
      mode === 'restore' ? listFlightBaseQuery(db) : listFlightsQuery(userId);
    existingFlights = await listQuery
      .where('date', 'in', Array.from(dates))
      .where('fromId', 'in', Array.from(froms))
      .where('toId', 'in', Array.from(tos))
      .execute();
  }

  const existingBySig = new Map<string, Flight>();
  for (const ef of existingFlights) {
    const key = signature(ef);
    if (!existingBySig.has(key)) existingBySig.set(key, ef);
  }

  const userPassengerByFlight = new Set<number>();
  const existingPassengersByFlight = new Map<
    number,
    Flight['passengers'][number][]
  >();
  for (const flight of existingFlights) {
    existingPassengersByFlight.set(flight.id, flight.passengers);
    if (flight.passengers.some((passenger) => passenger.userId === userId)) {
      userPassengerByFlight.add(flight.id);
    }
  }

  const flightsToInsert: CreateFlight[] = [];
  type PassengerInsert = Insertable<DB['flightPassenger']>;
  const passengersToAttach: PassengerInsert[] = [];
  const tracksToUpsert: Array<{
    flightId: number;
    track: NonNullable<CreateFlight['track']>;
    sent: RunwayTimes;
  }> = [];
  const referenceUpdates: Array<{
    flightId: number;
    update: MissingFlightReferenceUpdate;
  }> = [];

  for (const f of uniqueFlights) {
    const key = signature(f);
    const existingFlight = existingBySig.get(key);
    if (existingFlight) {
      const existingId = existingFlight.id;
      // A personal import may only enrich a matched flight the importer could
      // edit. Without that it still deduplicates, but leaves the flight alone.
      const canEnrich =
        mode === 'restore' ||
        canAccessResolvedOwnership(
          authorization,
          'update',
          userPassengerByFlight.has(existingId) ? 'own' : 'any',
        );
      if (canEnrich && f.track) {
        tracksToUpsert.push({
          flightId: existingId,
          track: f.track,
          sent: {
            takeoffActual: f.takeoffActual,
            landingActual: f.landingActual,
          },
        });
      }
      const referenceUpdate = canEnrich
        ? getMissingFlightReferenceUpdate(existingFlight, f)
        : null;
      if (referenceUpdate) {
        referenceUpdates.push({
          flightId: existingId,
          update: referenceUpdate,
        });
      }

      // Personal imports only deduplicate flights already owned by the importer.
      if (mode === 'personal' && userPassengerByFlight.has(existingId)) {
        continue;
      }

      const missingPassengers = getMissingImportPassengers(
        existingPassengersByFlight.get(existingId) ?? [],
        f.passengers,
      );
      for (const passenger of missingPassengers) {
        passengersToAttach.push({
          flightId: existingId,
          userId: passenger.userId,
          guestName: passenger.guestName,
          seat: passenger.seat,
          seatNumber: passenger.seatNumber,
          seatClass: passenger.seatClass,
          flightReason: passenger.flightReason,
        });
      }
      continue;
    }
    flightsToInsert.push(f);
  }

  // Insert new flights and their passengers
  let insertedFlights = 0;
  if (flightsToInsert.length) {
    await createManyFlightsPrimitive(
      db,
      flightsToInsert.map(withTrackEventTimes),
    );
    insertedFlights = flightsToInsert.length;
  }

  // Enrich and attach data to existing flights.
  const updatedFlights = referenceUpdates.length;
  let attachedPassengers = 0;
  if (
    referenceUpdates.length ||
    passengersToAttach.length ||
    tracksToUpsert.length
  ) {
    await db.transaction().execute(async (trx) => {
      for (const { flightId, update } of referenceUpdates) {
        if (update.airlineId != null) {
          await trx
            .updateTable('flight')
            .set({ airlineId: update.airlineId })
            .where('id', '=', flightId)
            .where('airlineId', 'is', null)
            .execute();
        }
        if (update.aircraftId != null) {
          await trx
            .updateTable('flight')
            .set({ aircraftId: update.aircraftId })
            .where('id', '=', flightId)
            .where('aircraftId', 'is', null)
            .execute();
        }
      }

      for (const { flightId, track, sent } of tracksToUpsert) {
        await upsertFlightTrackPrimitiveWithConnection(trx, flightId, track);
        await fillFlightTimesFromTrackWithConnection(
          trx,
          flightId,
          track,
          sent,
        );
      }

      if (passengersToAttach.length) {
        await trx
          .insertInto('flightPassenger')
          .values(passengersToAttach)
          .execute();
        attachedPassengers = passengersToAttach.length;
      }
    });
  }

  return { insertedFlights, updatedFlights, attachedPassengers };
};
