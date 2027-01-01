import { z } from 'zod';

import { findDateOrderError } from './date-order';
import {
  customFieldProblem,
  hasCustomFields,
  listFieldDefinitions,
  valuesOfStoredFlight,
  type FieldDefinitions,
} from './import-custom-fields';
import { personalImportProblem } from './import-matching';
import {
  planImport,
  type ImportedFlight,
  type ImportOptions,
  type ImportOutcome,
} from './plan-import';
import { newFlightProblem } from './refused-flight';

import { db } from '#lib/db/index.ts';
import type { CreateFlight } from '#lib/db/types.ts';
import type { AuthorizationContext } from '#lib/server/authorization/context.ts';
import { importedFlightSchema } from '#lib/zod/imported-flight.ts';

/** What an import would do with a flight, or why it would refuse it. */
export type FlightCheck = {
  outcome: ImportOutcome | 'refused';
  problem?: string;
};

const checkedFlightSchema = importedFlightSchema.extend({
  hasTrack: z.boolean().optional(),
});

/** What is wrong with a flight by itself, as an import would say it. */
const readFlight = (
  sent: unknown,
  { mode }: ImportOptions,
  { userId }: AuthorizationContext,
): { flight: ImportedFlight } | { problem: string } => {
  const { data: flight, error } = checkedFlightSchema.safeParse(sent);
  if (!flight) return { problem: error.issues[0]?.message ?? 'Invalid flight' };
  const dateError = findDateOrderError(flight);
  if (dateError) return { problem: dateError.message };
  const passengerProblem =
    mode === 'personal' ? personalImportProblem(flight, userId) : null;
  return passengerProblem ? { problem: `It ${passengerProblem}` } : { flight };
};

/** The flights that an import would refuse, and why. */
const findProblems = (
  { created, matched }: Awaited<ReturnType<typeof planImport>>,
  definitions: FieldDefinitions | null,
  { mode }: ImportOptions,
  { userId }: AuthorizationContext,
) => {
  const problems = new Map<CreateFlight, string>();
  for (const flight of created) {
    const problem = newFlightProblem(flight);
    if (problem) problems.set(flight, problem);
  }
  if (!definitions) return problems;

  const check = (
    flight: CreateFlight,
    values: Parameters<typeof customFieldProblem>[0],
  ) => {
    const problem = customFieldProblem(values, definitions);
    if (problem && !problems.has(flight)) problems.set(flight, problem);
  };
  for (const flight of created)
    check(flight, [
      { entityType: 'flight', values: flight.customFields },
      ...flight.passengers.map(({ customFields }) => ({
        entityType: 'flight_passenger' as const,
        values: customFields,
      })),
    ]);
  for (const { flight, stored, passengers, mayFillFields } of matched) {
    if (!mayFillFields) continue;
    // The import adds these first, and then fills in their values too.
    const added = passengers.map(({ userId, guestName }) => ({
      id: 0,
      userId,
      guestName,
    }));
    check(
      flight,
      valuesOfStoredFlight(
        stored.id,
        flight,
        [...stored.passengers, ...added],
        {
          userId,
          mode,
        },
      ),
    );
  }
  return problems;
};

const checkReadFlights = async (
  flights: readonly ImportedFlight[],
  authorization: AuthorizationContext,
  options: ImportOptions,
  definitions: FieldDefinitions | null,
): Promise<FlightCheck[]> => {
  const plan = await planImport(db, flights, authorization, options);
  const problems = findProblems(plan, definitions, options, authorization);
  if (!problems.size) return plan.outcomes.map((outcome) => ({ outcome }));

  // An import leaves these out, which can make a flight that repeated one of
  // them the first of its kind.
  const others = flights.filter((flight) => !problems.has(flight));
  const checks = (
    await checkReadFlights(others, authorization, options, definitions)
  ).values();
  return flights.map((flight) =>
    problems.has(flight)
      ? { outcome: 'refused', problem: problems.get(flight) }
      : checks.next().value!,
  );
};

/** What an import would do with each flight it is sent. Saves nothing. */
export const checkManyFlights = async (
  sent: readonly unknown[],
  authorization: AuthorizationContext,
  options: ImportOptions,
): Promise<FlightCheck[]> => {
  const read = sent.map((flight) => readFlight(flight, options, authorization));
  const flights = read.flatMap((one) => ('flight' in one ? [one.flight] : []));
  const definitions = flights.some(hasCustomFields)
    ? await listFieldDefinitions(db)
    : null;
  const checks = (
    await checkReadFlights(flights, authorization, options, definitions)
  ).values();
  return read.map((one) =>
    'flight' in one
      ? checks.next().value!
      : { outcome: 'refused', problem: one.problem },
  );
};
