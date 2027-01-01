import type { Insertable, Transaction } from 'kysely';

import { listFlightsQuery } from './flight-queries';
import {
  hasCustomFields,
  saveImportedCustomFields,
  valuesOfNewFlights,
  valuesOfStoredFlights,
} from './import-custom-fields';
import {
  fillFlightTimesFromTrack,
  type RunwayTimes,
  withTrackEventTimes,
} from './track-times';
import {
  dropRepeatedFlights,
  type FlightImportMode,
  getMissingFlightReferenceUpdate,
  getMissingImportPassengers,
  matchImportedFlights,
  type MissingFlightReferenceUpdate,
} from './import-matching';

import { RUNWAY_FILL_FIELDS } from '#lib/api/v1/fill-report.ts';
import { db } from '#lib/db/index.ts';
import {
  createManyFlightsPrimitive,
  listFlightBaseQuery,
  upsertFlightTrackPrimitive,
} from '#lib/db/queries.ts';
import type { DB } from '#lib/db/schema.d.ts';
import type { CreateFlight, Flight } from '#lib/db/types.ts';
import type { AuthorizationContext } from '#lib/server/authorization/context.ts';
import { canAccessResolvedOwnership } from '#lib/server/authorization/flight.ts';

const withRunwayTimes = (flight: CreateFlight) =>
  withTrackEventTimes(flight, RUNWAY_FILL_FIELDS);

/*
 * Saves flights produced by an importer, all of them or none. Importing a file
 * again only adds what is missing on the flights it finds.
 */
export const createManyFlights = async (
  incoming: CreateFlight[],
  authorization: AuthorizationContext,
  dedupe = true,
  mode: FlightImportMode = 'personal',
): Promise<{
  insertedFlights: number;
  updatedFlights: number;
  attachedPassengers: number;
}> => {
  const { userId } = authorization;
  const data = dedupe ? dropRepeatedFlights(incoming) : incoming;
  const insertFlights = async (
    trx: Transaction<DB>,
    flights: CreateFlight[],
  ) => {
    const created = await createManyFlightsPrimitive(
      trx,
      flights.map(withRunwayTimes),
    );
    if (flights.some(hasCustomFields))
      await saveImportedCustomFields(trx, valuesOfNewFlights(flights, created));
  };

  if (!dedupe) {
    const insertedFlights = data.length;
    const attachedPassengers = data.reduce(
      (acc, f) => acc + (f.passengers?.length ?? 0),
      0,
    );
    await db.transaction().execute((trx) => insertFlights(trx, data));
    return { insertedFlights, updatedFlights: 0, attachedPassengers };
  }

  if (data.length === 0)
    return { insertedFlights: 0, updatedFlights: 0, attachedPassengers: 0 };

  // Gather candidate filters
  const dates = new Set(data.map((f) => f.date));
  const froms = new Set(
    data.map((f) => f.from?.id).filter((id): id is number => !!id),
  );
  const tos = new Set(
    data.map((f) => f.to?.id).filter((id): id is number => !!id),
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

  const matches = matchImportedFlights(data, existingFlights);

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
  const tracksToAdd: Array<{
    flightId: number;
    track: NonNullable<CreateFlight['track']>;
    sent: RunwayTimes;
  }> = [];
  const referenceUpdates: Array<{
    flightId: number;
    update: MissingFlightReferenceUpdate;
  }> = [];

  const flightsToFill: Array<{ flightId: number; flight: CreateFlight }> = [];

  for (const f of data) {
    const existingFlight = matches.get(f);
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
        tracksToAdd.push({
          flightId: existingId,
          track: f.track,
          sent: {
            takeoffActual: f.takeoffActual,
            landingActual: f.landingActual,
          },
        });
      }
      if (canEnrich && hasCustomFields(f))
        flightsToFill.push({ flightId: existingId, flight: f });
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

  const insertedFlights = flightsToInsert.length;
  const updated = new Set(referenceUpdates.map(({ flightId }) => flightId));
  const attachedPassengers = passengersToAttach.length;
  if (
    flightsToInsert.length ||
    referenceUpdates.length ||
    passengersToAttach.length ||
    tracksToAdd.length ||
    flightsToFill.length
  ) {
    await db.transaction().execute(async (trx) => {
      if (flightsToInsert.length) await insertFlights(trx, flightsToInsert);

      // Enrich and attach data to existing flights.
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

      for (const { flightId, track, sent } of tracksToAdd) {
        const stored = await trx
          .selectFrom('flightTrack')
          .select('flightId')
          .where('flightId', '=', flightId)
          .executeTakeFirst();
        if (stored) continue;
        await upsertFlightTrackPrimitive(trx, flightId, track);
        await fillFlightTimesFromTrack(trx, flightId, track, {
          sent,
          fields: RUNWAY_FILL_FIELDS,
        });
      }

      if (passengersToAttach.length) {
        await trx
          .insertInto('flightPassenger')
          .values(passengersToAttach)
          .execute();
      }

      if (flightsToFill.length) {
        const filled = await saveImportedCustomFields(
          trx,
          await valuesOfStoredFlights(trx, flightsToFill, { userId, mode }),
        );
        for (const flightId of filled) updated.add(flightId);
      }
    });
  }

  return { insertedFlights, updatedFlights: updated.size, attachedPassengers };
};
