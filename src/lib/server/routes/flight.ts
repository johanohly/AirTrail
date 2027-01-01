import { TRPCError } from '@trpc/server';
import { z } from 'zod';

import { authedProcedure, permissionProcedure, router } from '../trpc';

import { db } from '#lib/db/index.ts';
import {
  DEFAULT_FLIGHT_SCOPE,
  flightScopeSchema,
  resolveFlightScope,
} from '#lib/flight/scope.ts';
import { attachFlightCustomFieldValues } from '#lib/server/utils/custom-fields.ts';
import { isPublicDemo } from '#lib/server/demo/mode.ts';
import { moveFlight } from '#lib/server/flight/move-flight.ts';
import type { CreateFlight } from '#lib/db/types.ts';
import { canDeduplicateOwnFlights } from '#lib/authorization/permissions.ts';
import { findDuplicateFlights } from '#lib/server/flight/find-duplicates.ts';
import { createManyFlights } from '#lib/server/flight/import-flights.ts';
import { checkManyFlights } from '#lib/server/flight/plan-import.ts';
import {
  deleteFlight,
  getFlight,
  listFlights,
  listFlightsInScope,
  listGuestNames,
} from '#lib/server/flight/flight-queries.ts';
import { FlightLookupError } from '#lib/server/flight/lookup/errors.ts';
import {
  findFlights,
  lookupAircraftFromReg,
} from '#lib/server/flight/lookup/flight-lookup.ts';
import {
  importModeProblem,
  personalImportProblem,
  validateFlightImportPermissions,
} from '#lib/server/flight/import-matching.ts';
import { findDateOrderError } from '#lib/server/flight/date-order.ts';
import { importedFlightSchema } from '#lib/zod/imported-flight.ts';
import { generateCsv } from '#lib/utils/csv.ts';
import { resolveFlightDistance } from '#lib/flight/distance.ts';
import { CustomFieldValidationError } from '#lib/server/utils/custom-fields.ts';
import { generateBackup, serializeBackup } from '#lib/server/utils/backup.ts';
import { hasPermission } from '#lib/server/authorization/authorize.ts';
import {
  canAccessFlight,
  canAccessFlights,
  canExportFlights,
  canListFlights,
} from '#lib/server/authorization/flight.ts';

const checkedFlightSchema = importedFlightSchema.extend({
  hasTrack: z.boolean().optional(),
});

export const flightRouter = router({
  lookup: authedProcedure
    .input(
      z.object({
        flightNumber: z.string(),
        date: z.string().datetime({ offset: true }).optional(),
        preferredRoute: z
          .object({
            from: z.string().optional(),
            to: z.string().optional(),
          })
          .optional(),
      }),
    )
    .query(async ({ input }) => {
      try {
        const results = await findFlights(input.flightNumber, {
          date: input.date,
          preferredRoute: input.preferredRoute,
        });

        // The below mess is required to maintain timezone through serialization
        return results.map((r) => ({
          ...r,
          departure: r.departure ? r.departure.toISOString() : null,
          departureTz:
            (r.departure ?? r.takeoffActual ?? r.departureScheduled)
              ?.timeZone ?? null,
          arrival: r.arrival ? r.arrival.toISOString() : null,
          arrivalTz:
            (r.arrival ?? r.landingActual ?? r.arrivalScheduled)?.timeZone ??
            null,
          departureScheduled: r.departureScheduled
            ? r.departureScheduled.toISOString()
            : null,
          arrivalScheduled: r.arrivalScheduled
            ? r.arrivalScheduled.toISOString()
            : null,
          takeoffActual: r.takeoffActual ? r.takeoffActual.toISOString() : null,
          landingActual: r.landingActual ? r.landingActual.toISOString() : null,
        }));
      } catch (error) {
        if (!(error instanceof FlightLookupError)) throw error;
        throw new TRPCError({
          code: error.kind === 'not_found' ? 'NOT_FOUND' : 'BAD_REQUEST',
          message: error.message,
        });
      }
    }),
  lookupAircraftByReg: authedProcedure
    .input(z.string())
    .query(async ({ input }) => {
      if (isPublicDemo()) return null;
      return await lookupAircraftFromReg(input);
    }),
  list: authedProcedure
    .input(flightScopeSchema.optional().default(DEFAULT_FLIGHT_SCOPE))
    .query(async ({ ctx: { user, authorization }, input }) => {
      if (!canListFlights(authorization, input)) {
        throw new TRPCError({ code: 'FORBIDDEN' });
      }
      const flights = await listFlightsInScope(
        resolveFlightScope(input, user.id),
      );
      return await attachFlightCustomFieldValues(db, flights);
    }),
  get: authedProcedure
    .input(z.number().int())
    .query(async ({ ctx: { authorization }, input }) => {
      const flight = (await canAccessFlight(authorization, 'read', input))
        ? await getFlight(input)
        : undefined;
      if (!flight) throw new TRPCError({ code: 'NOT_FOUND' });
      return flight;
    }),
  move: authedProcedure
    .input(
      z.object({
        id: z.number(),
        direction: z.enum(['earlier', 'later']),
        scope: flightScopeSchema.optional().default(DEFAULT_FLIGHT_SCOPE),
      }),
    )
    .mutation(async ({ ctx: { user, authorization }, input }) => {
      if (!canListFlights(authorization, input.scope)) {
        throw new TRPCError({ code: 'FORBIDDEN' });
      }
      if (!(await canAccessFlight(authorization, 'update', input.id))) {
        throw new TRPCError({ code: 'NOT_FOUND' });
      }
      const moved = await moveFlight(
        input.id,
        input.direction,
        resolveFlightScope(input.scope, user.id),
      );
      if (!moved) {
        throw new TRPCError({
          code: 'BAD_REQUEST',
          message: `This flight can't move ${input.direction}`,
        });
      }
    }),
  guests: permissionProcedure('flight.read.own').query(
    async ({ ctx: { user } }) => {
      return await listGuestNames(user.id);
    },
  ),
  delete: authedProcedure
    .input(z.number())
    .mutation(async ({ ctx: { authorization }, input }) => {
      if (!(await canAccessFlight(authorization, 'delete', input))) {
        throw new TRPCError({ code: 'NOT_FOUND' });
      }

      const resp = await deleteFlight(input);

      if (!resp.numDeletedRows) {
        throw new Error('Flight not found');
      }
    }),
  deleteMany: authedProcedure
    .input(z.array(z.number()))
    .mutation(async ({ ctx: { authorization }, input }) => {
      if (!(await canAccessFlights(authorization, 'delete', input))) {
        throw new TRPCError({ code: 'NOT_FOUND' });
      }

      await db.deleteFrom('flight').where('id', 'in', input).execute();
    }),
  deleteAll: authedProcedure.mutation(
    async ({ ctx: { user, authorization } }) => {
      if (!hasPermission(authorization, 'flight.delete.own')) {
        throw new TRPCError({ code: 'FORBIDDEN' });
      }
      const flightIds = await db
        .selectFrom('flight')
        .innerJoin('flightPassenger', 'flightPassenger.flightId', 'flight.id')
        .select('flight.id')
        .groupBy('flight.id')
        .having((eb) =>
          eb.and([
            eb(
              eb.fn.count(
                eb
                  .case()
                  .when('flightPassenger.userId', '=', user.id)
                  .then(1)
                  .else(null)
                  .end(),
              ),
              '=',
              1,
            ),
            eb(
              eb.fn.count(
                eb
                  .case()
                  .when('flightPassenger.userId', 'is', null)
                  .then(1)
                  .else(null)
                  .end(),
              ),
              '=',
              eb(eb.fn.count('flightPassenger.id'), '-', eb.lit(1)),
            ),
          ]),
        )
        .execute();

      if (flightIds.length === 0) {
        return;
      }

      const idsToDelete = flightIds.map((f) => f.id);
      await db.deleteFrom('flight').where('id', 'in', idsToDelete).execute();
    },
  ),
  /*
   * What `createMany` would do with each flight, without saving anything. Only a
   * mutation because the flights of a file don't fit in a URL.
   */
  checkMany: authedProcedure
    .input(
      z.object({
        flights: z.array(z.unknown()),
        dedupe: z.boolean(),
        mode: z.enum(['personal', 'restore']),
      }),
    )
    .mutation(async ({ ctx: { authorization }, input }) => {
      const modeProblem = importModeProblem(authorization, input.mode);
      if (modeProblem) {
        throw new TRPCError({ code: 'FORBIDDEN', message: modeProblem });
      }

      const read = input.flights.map((sent) => {
        const { data: flight, error } = checkedFlightSchema.safeParse(sent);
        if (!flight) {
          return { problem: error.issues[0]?.message ?? 'Invalid flight' };
        }
        const dateError = findDateOrderError(flight);
        if (dateError) return { problem: dateError.message };
        const passengerProblem =
          input.mode === 'personal' &&
          personalImportProblem(flight, authorization.userId);
        if (passengerProblem) return { problem: `It ${passengerProblem}` };
        return { flight };
      });
      const checks = (
        await checkManyFlights(
          read.flatMap(({ flight }) => flight ?? []),
          authorization,
          input,
        )
      ).values();
      return read.map(({ flight, problem }) =>
        flight
          ? checks.next().value!
          : { outcome: 'refused' as const, problem },
      );
    }),
  createMany: authedProcedure
    .input(
      z.object({
        // An importer can leave out what a file doesn't say. The schema decides
        // whether the flight is complete enough to store.
        flights: z.preprocess(
          (flights: (CreateFlight | z.input<typeof importedFlightSchema>)[]) =>
            flights,
          z.array(importedFlightSchema),
        ),
        dedupe: z.boolean().optional(),
        mode: z.enum(['personal', 'restore']).default('personal'),
      }),
    )
    .mutation(async ({ ctx: { authorization }, input }) => {
      for (const flight of input.flights) {
        const dateError = findDateOrderError(flight);
        if (dateError) {
          throw new TRPCError({
            code: 'BAD_REQUEST',
            message: dateError.message,
          });
        }
      }
      const permissionError = validateFlightImportPermissions(
        authorization,
        input.flights,
        input.mode,
      );
      if (permissionError) {
        throw new TRPCError({ code: 'FORBIDDEN', message: permissionError });
      }

      try {
        return await createManyFlights(
          input.flights,
          authorization,
          input.dedupe ?? true,
          input.mode,
        );
      } catch (error) {
        if (error instanceof CustomFieldValidationError)
          throw new TRPCError({ code: 'BAD_REQUEST', message: error.message });
        throw error;
      }
    }),
  /** How many flights the tool for duplicates would show. */
  duplicateCount: authedProcedure.query(
    async ({ ctx: { user, authorization } }) => {
      if (!canDeduplicateOwnFlights(authorization)) {
        throw new TRPCError({ code: 'FORBIDDEN' });
      }
      return findDuplicateFlights(await listFlights(user.id)).length;
    },
  ),
  exportJson: authedProcedure.query(
    async ({ ctx: { user, authorization } }) => {
      // The personal export intentionally remains separate from general read.
      // It is a bulk data operation.
      if (!canExportFlights(authorization, DEFAULT_FLIGHT_SCOPE)) {
        throw new TRPCError({ code: 'FORBIDDEN' });
      }
      const backup = await generateBackup(
        resolveFlightScope(DEFAULT_FLIGHT_SCOPE, user.id),
      );
      return serializeBackup(backup, 'json');
    },
  ),
  exportCsv: authedProcedure.query(async ({ ctx: { user, authorization } }) => {
    if (!canExportFlights(authorization, DEFAULT_FLIGHT_SCOPE)) {
      throw new TRPCError({ code: 'FORBIDDEN' });
    }
    const res = await listFlights(user.id);
    const flights = res.map(
      ({
        id: _,
        sortKey: _sortKey,
        passengers,
        manualDistance,
        trackDistance,
        ...flight
      }) => {
        const passenger = passengers.find(
          (passenger) => passenger.userId === user.id,
        );
        const distance = resolveFlightDistance({
          ...flight,
          manualDistance,
          trackDistance,
        });

        return {
          ...flight,
          distanceKm: distance ? Math.round(distance.km) : null,
          from: flight.from?.name,
          to: flight.to?.name,
          airline: flight.airline?.name,
          aircraft: flight.aircraft?.name,
          seat: passenger?.seat,
          seatNumber: passenger?.seatNumber,
          seatClass: passenger?.seatClass,
          flightReason: passenger?.flightReason,
        };
      },
    );

    return generateCsv(flights);
  }),
});
