import type { LookupOverwriteField } from '#lib/api/v1/fill-report.ts';
import { db } from '#lib/db/index.ts';
import { getFlightPrimitive } from '#lib/db/queries.ts';
import type { Flight } from '#lib/db/types.ts';
import { isPublicDemo } from '#lib/server/demo/mode.ts';
import {
  findStoredFlightMatch,
  planFlightCompletion,
  type LookupTarget,
} from '#lib/server/flight/lookup/complete-flight.ts';
import { FlightLookupError } from '#lib/server/flight/lookup/errors.ts';
import { withoutTrackConflicts } from '#lib/server/flight/track-times.ts';
import { flightTrackPayloadSchema } from '#lib/track/schema.ts';
import { requireFlightScope } from '../access';
import { ApiOperationError } from '../errors';
import type { ApiPrincipal } from '../principal';
import { flightDto } from './flights';

const lookupTarget = (flight: Flight): LookupTarget => {
  const { flightNumber, from, to } = flight;
  if (!flightNumber?.trim())
    throw new ApiOperationError(
      'validation_failed',
      'The flight has no flight number',
    );
  if (!from || !to)
    throw new ApiOperationError(
      'validation_failed',
      'The flight has no departure or arrival airport',
    );
  if (flight.datePrecision !== 'day')
    throw new ApiOperationError(
      'validation_failed',
      'Only a flight with a full date can be looked up',
    );
  return { ...flight, flightNumber, from, to };
};

const sameFlight = (a: LookupTarget, b: LookupTarget) =>
  a.flightNumber === b.flightNumber &&
  a.from.id === b.from.id &&
  a.to.id === b.to.id &&
  a.date === b.date;

const findMatch = async (target: LookupTarget) => {
  try {
    const match = await findStoredFlightMatch(target);
    if (match.kind === 'none')
      throw new ApiOperationError(
        'not_found',
        'No flight with this number was found on this route and date',
      );
    if (match.kind === 'ambiguous')
      throw new ApiOperationError(
        'conflict',
        `${match.count} flights with this number match this route and date`,
      );
    return match.result;
  } catch (error) {
    if (error instanceof FlightLookupError)
      throw new ApiOperationError('validation_failed', error.message);
    throw error;
  }
};

/*
 * Fills a stored flight's empty fields from a lookup of its own flight number,
 * date and route, and replaces the stored ones listed in `overwrite`. Returns
 * the flight and the fields written as `data` and, beside it, `fill`: what
 * happened to every field the lookup offered. The lookup runs
 * outside the transaction; the write re-reads the locked row, so a value saved
 * in the meantime is only replaced when `overwrite` lists it. Times that came
 * from the flight's track aren't reported as conflicts.
 */
export const lookupFlightDetails = async (
  principal: ApiPrincipal,
  id: number,
  { overwrite = [] }: { overwrite?: readonly LookupOverwriteField[] } = {},
) => {
  await requireFlightScope(principal, 'update', id);
  if (isPublicDemo())
    throw new ApiOperationError(
      'forbidden',
      'Flight lookups are disabled in the public demo',
    );
  const flight = await getFlightPrimitive(db, id);
  if (!flight) throw new ApiOperationError('not_found', 'Flight not found');
  const target = lookupTarget(flight);
  const result = await findMatch(target);

  const { changed, report } = await db.transaction().execute(async (trx) => {
    await trx
      .selectFrom('flight')
      .select('id')
      .where('id', '=', id)
      .forUpdate()
      .executeTakeFirst();
    await requireFlightScope(principal, 'update', id, trx);
    const current = await getFlightPrimitive(trx, id);
    if (!current) throw new ApiOperationError('not_found', 'Flight not found');
    const currentTarget = lookupTarget(current);
    if (!sameFlight(target, currentTarget))
      throw new ApiOperationError(
        'conflict',
        'The flight changed during the lookup',
      );
    const plan = planFlightCompletion(
      currentTarget,
      result,
      Date.now(),
      overwrite,
    );
    if (plan.changed.length > 0)
      await trx
        .updateTable('flight')
        .set(plan.values)
        .where('id', '=', id)
        .execute();
    const stored = await trx
      .selectFrom('flightTrack')
      .select('track')
      .where('flightId', '=', id)
      .executeTakeFirst();
    const track = flightTrackPayloadSchema.safeParse(stored?.track);
    return track.success
      ? {
          ...plan,
          report: withoutTrackConflicts(plan.report, track.data, currentTarget),
        }
      : plan;
  });

  return { data: { flight: await flightDto(id), changed }, fill: report };
};
