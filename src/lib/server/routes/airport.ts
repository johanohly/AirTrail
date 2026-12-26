import { TRPCError } from '@trpc/server';
import { z } from 'zod';

import { db } from '#lib/db/index.ts';
import {
  authedProcedure,
  permissionProcedure,
  router,
} from '#lib/server/trpc.ts';
import { getAirport } from '#lib/server/utils/airport.ts';
import { updateAirports } from '#lib/utils/data/airports/source.ts';
import { pluralize, quantify } from '#lib/utils/string.ts';

export const airportRouter = router({
  get: authedProcedure.input(z.number()).query(async ({ input }) => {
    return await getAirport(input);
  }),
  getFromIcao: authedProcedure.input(z.string()).query(async ({ input }) => {
    return (
      (await db
        .selectFrom('airport')
        .selectAll()
        .where('icao', 'ilike', input)
        .executeTakeFirst()) ?? null
    );
  }),
  getFromIata: authedProcedure.input(z.string()).query(async ({ input }) => {
    return (
      (await db
        .selectFrom('airport')
        .selectAll()
        .where('iata', 'ilike', input)
        .executeTakeFirst()) ?? null
    );
  }),
  getData: authedProcedure.query(async () => {
    const numAirports = await db
      .selectFrom('airport')
      .select((eb) => eb.fn.count('airport.id').as('count'))
      .where('custom', '=', false)
      .executeTakeFirst();

    const customAirports = await db
      .selectFrom('airport')
      .selectAll()
      .where('custom', '=', true)
      .orderBy('id')
      .execute();

    return {
      numAirports: Number(numAirports?.count ?? 0),
      customAirports,
    };
  }),
  delete: permissionProcedure('data.airports.manage')
    .input(z.number())
    .mutation(async ({ input }) => {
      // A flight saved with this airport takes a key-share lock on its row, so
      // locking the row first makes that save wait for the delete (and fail),
      // or makes the delete wait until the flight is committed and counted.
      return await db.transaction().execute(async (trx) => {
        const airport = await trx
          .selectFrom('airport')
          .select('id')
          .where('id', '=', input)
          .where('custom', '=', true)
          .forUpdate()
          .executeTakeFirst();
        if (!airport) return false;

        const { count } = await trx
          .selectFrom('flight')
          .select((eb) => eb.fn.countAll<string>().as('count'))
          .where((eb) =>
            eb.or([eb('fromId', '=', input), eb('toId', '=', input)]),
          )
          .executeTakeFirstOrThrow();
        const flights = Number(count);
        if (flights > 0) {
          throw new TRPCError({
            code: 'CONFLICT',
            message: `This airport is used by ${quantify(flights, 'flight')}. Change ${pluralize(flights, 'its', 'their')} airport first.`,
          });
        }

        await trx.deleteFrom('airport').where('id', '=', input).execute();
        return true;
      });
    }),
  updateFromSource: permissionProcedure('data.airports.manage').mutation(
    async () => {
      return await updateAirports();
    },
  ),
});
