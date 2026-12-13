import { z } from 'zod';

import { db } from '#lib/db/index.ts';
import {
  authedProcedure,
  permissionProcedure,
  router,
} from '#lib/server/trpc.ts';
import { getAirport } from '#lib/server/utils/airport.ts';
import { updateAirports } from '#lib/utils/data/airports/source.ts';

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
      .execute();

    return {
      numAirports: Number(numAirports?.count ?? 0),
      customAirports,
    };
  }),
  delete: permissionProcedure('data.airports.manage')
    .input(z.number())
    .mutation(async ({ input }) => {
      const result = await db
        .deleteFrom('airport')
        .where('id', '=', input)
        .execute();
      return result.length > 0;
    }),
  updateFromSource: permissionProcedure('data.airports.manage').mutation(
    async () => {
      return await updateAirports();
    },
  ),
});
