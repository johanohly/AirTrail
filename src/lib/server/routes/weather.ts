import { z } from 'zod';

import { db } from '#lib/db/index.ts';
import { isPublicDemo } from '#lib/server/demo/mode.ts';
import { authedProcedure, router } from '#lib/server/trpc.ts';
import { getParsedMetar } from '#lib/server/utils/metar.ts';

export const weatherRouter = router({
  getMetar: authedProcedure
    .input(z.string().regex(/^[A-Za-z][A-Za-z0-9]{3}$/))
    .query(async ({ ctx, input }) => {
      // Demo visitors are anonymous, so they don't get to drive outbound requests.
      if (isPublicDemo()) return null;

      // Restrict to ICAOs referenced by an actual flight to limit outbound
      // fetches and prevent enumeration of arbitrary station codes.
      const referenced = await db
        .selectFrom('airport')
        .select('airport.id')
        .where('airport.icao', 'ilike', input)
        .where((eb) =>
          eb.or([
            eb.exists(
              eb
                .selectFrom('flight')
                .innerJoin(
                  'flightPassenger',
                  'flightPassenger.flightId',
                  'flight.id',
                )
                .select('flight.id')
                .where('flightPassenger.userId', '=', ctx.user.id)
                .whereRef('flight.fromId', '=', 'airport.id'),
            ),
            eb.exists(
              eb
                .selectFrom('flight')
                .innerJoin(
                  'flightPassenger',
                  'flightPassenger.flightId',
                  'flight.id',
                )
                .select('flight.id')
                .where('flightPassenger.userId', '=', ctx.user.id)
                .whereRef('flight.toId', '=', 'airport.id'),
            ),
          ]),
        )
        .limit(1)
        .executeTakeFirst();
      if (!referenced) return null;
      return await getParsedMetar(input);
    }),
});
