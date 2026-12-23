import { TRPCError } from '@trpc/server';
import type { ExpressionBuilder } from 'kysely';
import { z } from 'zod';

import { db } from '#lib/db/index.ts';
import type { DB } from '#lib/db/schema';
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
      .execute();

    return {
      numAirports: Number(numAirports?.count ?? 0),
      customAirports,
    };
  }),
  delete: permissionProcedure('data.airports.manage')
    .input(z.number())
    .mutation(async ({ input }) => {
      const usedBy = (eb: ExpressionBuilder<DB, 'flight'>) =>
        eb.or([eb('fromId', '=', input), eb('toId', '=', input)]);

      // Deleting an airport would clear it from its flights, so the check
      // and the delete run as one statement.
      const result = await db
        .deleteFrom('airport')
        .where('id', '=', input)
        .where(({ not, exists }) =>
          not(exists(db.selectFrom('flight').select('id').where(usedBy))),
        )
        .executeTakeFirst();
      if (result.numDeletedRows > 0n) return true;

      const { count } = await db
        .selectFrom('flight')
        .select((eb) => eb.fn.countAll<string>().as('count'))
        .where(usedBy)
        .executeTakeFirstOrThrow();
      const flights = Number(count);
      if (flights > 0) {
        throw new TRPCError({
          code: 'CONFLICT',
          message: `This airport is used by ${quantify(flights, 'flight')}. Change ${pluralize(flights, 'its', 'their')} airport first.`,
        });
      }
      return false;
    }),
  updateFromSource: permissionProcedure('data.airports.manage').mutation(
    async () => {
      return await updateAirports();
    },
  ),
});
