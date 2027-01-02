import type { Insertable, Transaction } from 'kysely';

import {
  hasCustomFields,
  saveImportedCustomFields,
  valuesOfNewFlights,
  valuesOfStoredFlights,
} from './import-custom-fields';
import { withImportLock } from './import-lock';
import type { FlightImportMode } from './import-matching';
import { planImport, type ImportOutcome } from './plan-import';
import { newFlightProblem, RefusedFlightError } from './refused-flight';
import { fillFlightTimesFromTrack, withTrackEventTimes } from './track-times';

import { RUNWAY_FILL_FIELDS } from '#lib/api/v1/fill-report.ts';
import {
  createManyFlightsPrimitive,
  upsertFlightTrackPrimitive,
} from '#lib/db/queries.ts';
import type { DB } from '#lib/db/schema.d.ts';
import type { CreateFlight } from '#lib/db/types.ts';
import type { AuthorizationContext } from '#lib/server/authorization/context.ts';

const withRunwayTimes = (flight: CreateFlight) =>
  withTrackEventTimes(flight, RUNWAY_FILL_FIELDS);

type MatchedFlights = Awaited<ReturnType<typeof planImport>>['matched'];

const fillAirlinesAndAircraft = async (
  trx: Transaction<DB>,
  matched: MatchedFlights,
) => {
  for (const { stored, references } of matched) {
    if (references?.airlineId != null) {
      await trx
        .updateTable('flight')
        .set({ airlineId: references.airlineId })
        .where('id', '=', stored.id)
        .where('airlineId', 'is', null)
        .execute();
    }
    if (references?.aircraftId != null) {
      await trx
        .updateTable('flight')
        .set({ aircraftId: references.aircraftId })
        .where('id', '=', stored.id)
        .where('aircraftId', 'is', null)
        .execute();
    }
  }
};

const fillTracks = async (trx: Transaction<DB>, matched: MatchedFlights) => {
  for (const { flight, stored, mayFillTrack } of matched) {
    if (!mayFillTrack || !flight.track) continue;
    const tracked = await trx
      .selectFrom('flightTrack')
      .select('flightId')
      .where('flightId', '=', stored.id)
      .executeTakeFirst();
    if (tracked) continue;
    await upsertFlightTrackPrimitive(trx, stored.id, flight.track);
    await fillFlightTimesFromTrack(trx, stored.id, flight.track, {
      sent: {
        takeoffActual: flight.takeoffActual,
        landingActual: flight.landingActual,
      },
      fields: RUNWAY_FILL_FIELDS,
    });
  }
};

/*
 * Saves flights produced by an importer, all of them or none, and returns what
 * happened to each. Importing a file again only adds what is missing on the
 * flights it finds.
 */
export const createManyFlights = async (
  incoming: CreateFlight[],
  authorization: AuthorizationContext,
  dedupe = true,
  mode: FlightImportMode = 'personal',
): Promise<ImportOutcome[]> => {
  const { userId } = authorization;
  return await withImportLock(userId, async (trx) => {
    const { created, matched, outcomes } = await planImport(
      trx,
      incoming,
      authorization,
      { dedupe, mode },
    );
    for (const flight of created) {
      const problem = newFlightProblem(flight);
      if (problem) throw new RefusedFlightError(problem);
    }
    const passengersToAttach = matched.flatMap(({ stored, passengers }) =>
      passengers.map((passenger): Insertable<DB['flightPassenger']> => ({
        flightId: stored.id,
        userId: passenger.userId,
        guestName: passenger.guestName,
        seat: passenger.seat,
        seatNumber: passenger.seatNumber,
        seatClass: passenger.seatClass,
        flightReason: passenger.flightReason,
      })),
    );
    const flightsToFill = matched.flatMap(
      ({ flight, stored, mayFillFields }) =>
        mayFillFields ? [{ flightId: stored.id, flight }] : [],
    );

    if (created.length) {
      const ids = await createManyFlightsPrimitive(
        trx,
        created.map(withRunwayTimes),
      );
      if (created.some(hasCustomFields))
        await saveImportedCustomFields(trx, valuesOfNewFlights(created, ids));
    }

    await fillAirlinesAndAircraft(trx, matched);
    await fillTracks(trx, matched);

    if (passengersToAttach.length) {
      await trx
        .insertInto('flightPassenger')
        .values(passengersToAttach)
        .execute();
    }

    if (flightsToFill.length) {
      await saveImportedCustomFields(
        trx,
        await valuesOfStoredFlights(trx, flightsToFill, { userId, mode }),
      );
    }
    return outcomes;
  });
};
