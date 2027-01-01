import { listFlightsQuery } from './flight-queries';
import {
  customFieldProblem,
  hasCustomFields,
  listFieldDefinitions,
  listStoredValues,
  valueKeys,
  valuesOfStoredFlight,
  type FieldDefinitions,
} from './import-custom-fields';
import {
  dropRepeatedFlights,
  type FlightImportMode,
  getMissingFlightReferenceUpdate,
  getMissingImportPassengers,
  matchImportedFlights,
} from './import-matching';

import { db } from '#lib/db/index.ts';
import { listFlightBaseQuery } from '#lib/db/queries.ts';
import type { CreateFlight, Flight } from '#lib/db/types.ts';
import type { AuthorizationContext } from '#lib/server/authorization/context.ts';
import { canAccessResolvedOwnership } from '#lib/server/authorization/flight.ts';

/** A check leaves out the tracks, which can be megabytes, and only names them. */
type ImportedFlight = CreateFlight & { hasTrack?: boolean };
type ImportOptions = { dedupe: boolean; mode: FlightImportMode };

/*
 * What an import does with a flight: it is saved, it repeats another flight of
 * the same import, or it is stored already. A stored one can still get details
 * it doesn't have.
 */
export type ImportOutcome = 'new' | 'repeated' | 'known' | 'completed';

const findStoredFlights = async (
  flights: readonly CreateFlight[],
  userId: string,
  mode: FlightImportMode,
): Promise<Flight[]> => {
  const dates = new Set(flights.map(({ date }) => date));
  const froms = new Set(flights.flatMap(({ from }) => from?.id ?? []));
  const tos = new Set(flights.flatMap(({ to }) => to?.id ?? []));
  if (!dates.size || !froms.size || !tos.size) return [];
  const query =
    mode === 'restore' ? listFlightBaseQuery(db) : listFlightsQuery(userId);
  return await query
    .where('date', 'in', [...dates])
    .where('fromId', 'in', [...froms])
    .where('toId', 'in', [...tos])
    // Between equal flights, the check and the import must pick the same one.
    .orderBy('flight.id')
    .execute();
};

/** What an import adds to a flight that is stored already. */
const planMatch = (
  flight: ImportedFlight,
  stored: Flight,
  authorization: AuthorizationContext,
  mode: FlightImportMode,
) => {
  const isOwn = stored.passengers.some(
    (passenger) => passenger.userId === authorization.userId,
  );
  // A personal import may only enrich a matched flight the importer could edit.
  // Without that it still deduplicates, but leaves the flight alone.
  const canEnrich =
    mode === 'restore' ||
    canAccessResolvedOwnership(authorization, 'update', isOwn ? 'own' : 'any');
  return {
    flight,
    stored,
    references: canEnrich
      ? getMissingFlightReferenceUpdate(stored, flight)
      : null,
    // Personal imports only deduplicate flights already owned by the importer.
    passengers:
      mode === 'personal' && isOwn
        ? []
        : getMissingImportPassengers(stored.passengers, flight.passengers),
    hasTrack: canEnrich && (!!flight.track || !!flight.hasTrack),
    hasFields: canEnrich && hasCustomFields(flight),
  };
};
type PlannedMatch = ReturnType<typeof planMatch>;

/** The stored flights in `matched` that get their first track. */
const findFirstTracks = async (matched: readonly PlannedMatch[]) => {
  const ids = matched.flatMap(({ stored, hasTrack }) =>
    hasTrack ? [stored.id] : [],
  );
  if (!ids.length) return new Set<number>();
  const tracked = await db
    .selectFrom('flightTrack')
    .select('flightId')
    .where('flightId', 'in', ids)
    .execute();
  return new Set(ids).difference(
    new Set(tracked.map(({ flightId }) => flightId)),
  );
};

/** The stored flights in `matched` with an empty custom field to fill. */
const findFieldFills = async (
  matched: readonly PlannedMatch[],
  { userId }: AuthorizationContext,
  mode: FlightImportMode,
) => {
  const imported = matched.flatMap(({ flight, stored, hasFields }) =>
    hasFields
      ? valuesOfStoredFlight(stored.id, flight, stored.passengers, {
          userId,
          mode,
        })
      : [],
  );
  if (!imported.length) return new Set<number>();
  const stored = await listStoredValues(db, imported);
  return new Set(
    imported.flatMap((values) =>
      valueKeys(values).some((key) => !stored.has(key))
        ? [values.flightId]
        : [],
    ),
  );
};

/*
 * What an import does with every flight, before anything is saved. Saving and
 * checking both start here, so a check can't promise anything else.
 */
export const planImport = async (
  incoming: readonly ImportedFlight[],
  authorization: AuthorizationContext,
  { dedupe, mode }: ImportOptions,
) => {
  const flights = dedupe ? dropRepeatedFlights([...incoming]) : [...incoming];
  const matches = dedupe
    ? matchImportedFlights(
        flights,
        await findStoredFlights(flights, authorization.userId, mode),
      )
    : new Map<CreateFlight, Flight>();
  const created = flights.filter((flight) => !matches.has(flight));
  // In the order of the file: when two flights complete the same stored one, the
  // first of them fills it.
  const matched = flights.flatMap((flight) => {
    const stored = matches.get(flight);
    return stored ? [planMatch(flight, stored, authorization, mode)] : [];
  });

  const [tracks, fields] = await Promise.all([
    findFirstTracks(matched),
    findFieldFills(matched, authorization, mode),
  ]);
  const outcomes = new Map<CreateFlight, ImportOutcome>(
    created.map((flight) => [flight, 'new']),
  );
  for (const { flight, stored, references, passengers } of matched) {
    const isCompleted =
      references ||
      passengers.length ||
      tracks.has(stored.id) ||
      fields.has(stored.id);
    outcomes.set(flight, isCompleted ? 'completed' : 'known');
  }
  return {
    created,
    matched,
    outcomes: incoming.map((flight) => outcomes.get(flight) ?? 'repeated'),
  };
};

type FlightCheck = { outcome: ImportOutcome | 'refused'; problem?: string };

/** Flights whose custom fields the import would refuse, and why. */
const findFieldProblems = (
  { created, matched }: Awaited<ReturnType<typeof planImport>>,
  definitions: FieldDefinitions,
  { userId }: AuthorizationContext,
  mode: FlightImportMode,
) => {
  const imported = [
    ...created.map((flight) => ({
      flight,
      values: [
        { entityType: 'flight' as const, values: flight.customFields },
        ...flight.passengers.map(({ customFields }) => ({
          entityType: 'flight_passenger' as const,
          values: customFields,
        })),
      ],
    })),
    ...matched.flatMap(({ flight, stored, hasFields }) =>
      hasFields
        ? [
            {
              flight,
              values: valuesOfStoredFlight(
                stored.id,
                flight,
                stored.passengers,
                { userId, mode },
              ),
            },
          ]
        : [],
    ),
  ];
  return new Map(
    imported.flatMap(({ flight, values }) => {
      const problem = customFieldProblem(values, definitions);
      return problem ? [[flight, problem] as const] : [];
    }),
  );
};

/** What an import would do with each flight. Saves nothing. */
export const checkManyFlights = async (
  incoming: readonly ImportedFlight[],
  authorization: AuthorizationContext,
  options: ImportOptions,
): Promise<FlightCheck[]> => {
  const definitions = incoming.some(hasCustomFields)
    ? await listFieldDefinitions(db)
    : null;
  const problems = new Map<CreateFlight, string>();
  for (;;) {
    const accepted = incoming.filter((flight) => !problems.has(flight));
    const plan = await planImport(accepted, authorization, options);
    const found = definitions
      ? findFieldProblems(plan, definitions, authorization, options.mode)
      : new Map<CreateFlight, string>();
    if (!found.size) {
      const outcomes = new Map<CreateFlight, ImportOutcome>(
        accepted.map((flight, index) => [flight, plan.outcomes[index]!]),
      );
      return incoming.map((flight) => {
        const problem = problems.get(flight);
        return problem
          ? { outcome: 'refused', problem }
          : { outcome: outcomes.get(flight)! };
      });
    }
    // An import leaves these out, which can make a flight that repeated one of
    // them the first of its kind.
    for (const [flight, problem] of found) problems.set(flight, problem);
  }
};
