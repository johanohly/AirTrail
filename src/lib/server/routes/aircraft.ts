import { z } from 'zod';

import { db } from '#lib/db/index.ts';
import {
  authedProcedure,
  permissionProcedure,
  router,
} from '#lib/server/trpc.ts';
import {
  getAircraft,
  getAircraftByIcao,
  getAircraftByName,
} from '#lib/server/utils/aircraft.ts';
import { getAircraftPhoto } from '#lib/server/utils/aircraft-photos.ts';
import { syncAircraft } from '#lib/server/utils/sync.ts';

export const aircraftRouter = router({
  get: authedProcedure.input(z.number()).query(async ({ input }) => {
    return await getAircraft(input);
  }),
  getByIcao: authedProcedure.input(z.string()).query(async ({ input }) => {
    return await getAircraftByIcao(input);
  }),
  getByName: authedProcedure.input(z.string()).query(async ({ input }) => {
    return await getAircraftByName(input);
  }),
  getPhoto: authedProcedure
    .input(z.string().max(64))
    .query(async ({ input }) => {
      return await getAircraftPhoto(input);
    }),
  list: authedProcedure.query(async () => {
    return await db
      .selectFrom('aircraft')
      .selectAll()
      .orderBy('name')
      .execute();
  }),
  delete: permissionProcedure('data.aircraft.manage')
    .input(z.number())
    .mutation(async ({ input }) => {
      const result = await db
        .deleteFrom('aircraft')
        .where('id', '=', input)
        .execute();
      return result.length > 0;
    }),
  sync: permissionProcedure('data.aircraft.manage')
    .input(z.object({ overwrite: z.boolean().optional() }))
    .mutation(async ({ input }) => {
      return await syncAircraft(input);
    }),
});
