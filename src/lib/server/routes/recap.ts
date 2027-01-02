import { TRPCError } from '@trpc/server';
import { z } from 'zod';

import { db } from '#lib/db/index.ts';
import { applyStamps } from '#lib/recap/airport-stamps.ts';
import { permissionProcedure, router } from '#lib/server/trpc.ts';

const RecapAccountSchema = z.object({ userId: z.string() });
const AirportIdsSchema = z.array(z.int32().positive()).max(100_000);

// A tab can outlive the session it loaded its flights from.
const ownRecap = permissionProcedure('flight.read.own')
  .input(RecapAccountSchema)
  .use(({ ctx, input, next }) => {
    if (ctx.user.id !== input.userId)
      throw new TRPCError({ code: 'FORBIDDEN' });
    return next();
  });

export const recapRouter = router({
  state: ownRecap.query(async ({ ctx }) => {
    const row = await db
      .selectFrom('userRecap')
      .select(['airportIds', 'dismissedYear'])
      .where('userId', '=', ctx.user.id)
      .executeTakeFirst();
    return row ?? null;
  }),
  record: ownRecap
    .input(
      z.object({
        initial: z.boolean(),
        added: AirportIdsSchema,
        removed: AirportIdsSchema,
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.user.id;
      if (input.initial) {
        await db
          .insertInto('userRecap')
          .values({ userId, airportIds: input.added })
          .onConflict((oc) => oc.column('userId').doNothing())
          .execute();
        return [];
      }
      return db.transaction().execute(async (trx) => {
        const row = await trx
          .selectFrom('userRecap')
          .select('airportIds')
          .where('userId', '=', userId)
          .forUpdate()
          .executeTakeFirstOrThrow();
        const { airportIds, fresh } = applyStamps(row.airportIds, input);
        await trx
          .updateTable('userRecap')
          .set({ airportIds })
          .where('userId', '=', userId)
          .execute();
        return fresh;
      });
    }),
  dismiss: ownRecap
    .input(z.object({ year: z.int().min(1).max(9999) }))
    .mutation(async ({ ctx, input }) => {
      await db
        .updateTable('userRecap')
        .set((eb) => ({
          dismissedYear: eb.fn<number>('greatest', [
            'dismissedYear',
            eb.val(input.year),
          ]),
        }))
        .where('userId', '=', ctx.user.id)
        .returning('userId')
        .executeTakeFirstOrThrow();
    }),
});
