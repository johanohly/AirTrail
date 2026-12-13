import { TRPCError } from '@trpc/server';
import { sql } from 'kysely';
import { z } from 'zod';

import {
  authedProcedure,
  permissionProcedure,
  publicProcedure,
  router,
} from '../trpc';

import { db } from '#lib/db/index.ts';
import { hasPermission } from '#lib/server/authorization/authorize.ts';
import { loadLockedAuthorizationContext } from '#lib/server/authorization/context.ts';
import {
  canActOnUser,
  listDirectoryUsers,
} from '#lib/server/authorization/users.ts';
import { lockRoles } from '#lib/server/authorization/roles.ts';
import { createApiKey } from '#lib/server/utils/auth.ts';
import { updateUserPreferences } from '#lib/server/utils/user.ts';
import { updatePreferencesSchema } from '#lib/zod/user.ts';
import { grantableSubset } from '#lib/api/v1/scopes.ts';
import { customFlightReasonsSchema } from '#lib/utils/flight-reasons.ts';

export const userRouter = router({
  flightReasons: authedProcedure.query(async ({ ctx }) => {
    const user = await db
      .selectFrom('user')
      .select('customFlightReasons')
      .where('id', '=', ctx.user.id)
      .executeTakeFirstOrThrow();
    return user.customFlightReasons;
  }),
  updateFlightReasons: authedProcedure
    .input(customFlightReasonsSchema)
    .mutation(async ({ ctx, input }) => {
      await db
        .updateTable('user')
        .set({ customFlightReasons: input })
        .where('id', '=', ctx.user.id)
        .execute();
      return true;
    }),
  me: authedProcedure.query(({ ctx: { user } }) => {
    return user;
  }),
  isSetup: publicProcedure.query(async () => {
    const users = await db
      .selectFrom('user')
      .select(sql`1`.as('exists'))
      .limit(1)
      .execute();
    return users.length > 0;
  }),
  delete: authedProcedure.input(z.string()).mutation(async ({ ctx, input }) => {
    return await db.transaction().execute(async (trx) => {
      const currentAuthorization = await loadLockedAuthorizationContext(
        ctx.authorization.userId,
        trx,
      );
      if (!currentAuthorization) {
        throw new TRPCError({ code: 'FORBIDDEN' });
      }
      const user = await trx
        .selectFrom('user')
        .select(['id', 'isOwner', 'roleId'])
        .where('id', '=', input)
        .forUpdate()
        .executeTakeFirst();
      if (!user) return false;
      if (user.isOwner) throw new TRPCError({ code: 'FORBIDDEN' });
      await lockRoles(trx, [user.roleId]);
      if (
        ctx.user.id !== input &&
        (!hasPermission(currentAuthorization, 'users.delete') ||
          !(await canActOnUser(currentAuthorization, user, trx)))
      ) {
        throw new TRPCError({ code: 'FORBIDDEN' });
      }

      const affectedFlights = await trx
        .selectFrom('flightPassenger')
        .select('flightId')
        .where('userId', '=', input)
        .execute();

      const result = await trx
        .deleteFrom('user')
        .where('id', '=', input)
        .executeTakeFirst();

      const affectedFlightIds = affectedFlights.map(({ flightId }) => flightId);
      if (affectedFlightIds.length > 0) {
        await trx
          .deleteFrom('flight')
          .where('id', 'in', affectedFlightIds)
          .where(({ not, exists, selectFrom }) =>
            not(
              exists(
                selectFrom('flightPassenger')
                  .select('id')
                  .whereRef('flightPassenger.flightId', '=', 'flight.id'),
              ),
            ),
          )
          .execute();
      }

      return result.numDeletedRows > 0;
    });
  }),
  list: permissionProcedure('users.directory.read').query(async ({ ctx }) =>
    listDirectoryUsers(ctx.authorization),
  ),
  listApiKeys: authedProcedure.query(async ({ ctx }) => {
    return db
      .selectFrom('apiKey')
      .select(['id', 'name', 'createdAt', 'lastUsed', 'scopes'])
      .where('userId', '=', ctx.user.id)
      .execute();
  }),
  createApiKey: authedProcedure
    .input(
      z.object({ name: z.string().trim().min(1), scopes: z.array(z.string()) }),
    )
    .mutation(async ({ ctx, input }) => {
      const scopes = grantableSubset(ctx.authorization, input.scopes);
      if (!scopes) {
        throw new TRPCError({
          code: 'FORBIDDEN',
          message: 'One or more requested scopes are not available.',
        });
      }
      return await createApiKey(ctx.user.id, input.name, scopes);
    }),
  deleteApiKey: authedProcedure
    .input(z.number())
    .mutation(async ({ ctx, input }) => {
      const result = await db
        .deleteFrom('apiKey')
        .where('id', '=', input)
        .where('userId', '=', ctx.user.id)
        .executeTakeFirst();
      return result.numDeletedRows > 0;
    }),
  listConnectedApps: authedProcedure.query(async ({ ctx }) =>
    db
      .selectFrom('oauthGrant')
      .innerJoin('oauthClient', 'oauthClient.id', 'oauthGrant.clientId')
      .select([
        'oauthGrant.id',
        'oauthGrant.resource',
        'oauthGrant.scopes',
        'oauthGrant.updatedAt',
        'oauthClient.name',
      ])
      .where('oauthGrant.userId', '=', ctx.user.id)
      .orderBy('oauthGrant.updatedAt', 'desc')
      .execute(),
  ),
  revokeConnectedApp: authedProcedure
    .input(z.string())
    .mutation(async ({ ctx, input }) => {
      const result = await db
        .deleteFrom('oauthGrant')
        .where('id', '=', input)
        .where('userId', '=', ctx.user.id)
        .executeTakeFirst();
      return result.numDeletedRows > 0;
    }),
  updatePreferences: authedProcedure
    .input(updatePreferencesSchema)
    .mutation(async ({ ctx, input }) => {
      await updateUserPreferences(ctx.user.id, input);
      return true;
    }),
});
