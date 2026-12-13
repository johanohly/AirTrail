import { TRPCError } from '@trpc/server';
import { z } from 'zod';

import {
  authedProcedure,
  permissionProcedure,
  publicProcedure,
  router,
} from '../trpc';

import { db } from '#lib/db/index.ts';
import { appConfig } from '#lib/server/utils/config.ts';
import {
  discoverOAuthClient,
  getAuthorizeUrl,
  OAuthConfigurationError,
  OAUTH_CODE_VERIFIER_COOKIE,
  OAUTH_LINK_COOKIE,
  OAUTH_STATE_COOKIE,
  oauthCookieName,
  oauthLinkBinding,
} from '#lib/server/utils/oauth.ts';
import { oauthConfigSchema } from '#lib/zod/config.ts';

export const oauthRouter = router({
  testConfiguration: permissionProcedure('instance.oauth.manage')
    .input(oauthConfigSchema)
    .mutation(async ({ input }) => {
      const currentConfig = await appConfig.get();
      if (!currentConfig) {
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Could not load the current OAuth configuration.',
        });
      }
      try {
        const client = await discoverOAuthClient({
          ...input,
          clientSecret: input.clientSecret || currentConfig.oauth.clientSecret,
        });
        const metadata = client.serverMetadata();
        return {
          issuer: metadata.issuer,
          authorizationEndpoint: metadata.authorization_endpoint ?? null,
          tokenEndpoint: metadata.token_endpoint ?? null,
          supportsPkce: metadata.supportsPKCE(),
        };
      } catch (error) {
        if (error instanceof OAuthConfigurationError) {
          throw new TRPCError({ code: 'BAD_REQUEST', message: error.message });
        }
        throw error;
      }
    }),
  authorize: publicProcedure
    .input(z.object({ redirect: z.string(), link: z.boolean().default(false) }))
    .mutation(async ({ ctx, input }) => {
      const config = await appConfig.get();
      if (!config?.oauth?.enabled) {
        throw new Error('OAuth is not enabled');
      }
      if (input.link && !ctx.session) {
        throw new TRPCError({ code: 'UNAUTHORIZED' });
      }

      const { codeVerifier, state, url } = await getAuthorizeUrl(
        input.redirect,
      );
      const secure = ctx.url.protocol === 'https:';
      const cookieOptions = {
        httpOnly: true,
        maxAge: 10 * 60,
        path: '/',
        sameSite: 'lax' as const,
        secure,
      };
      const name = (cookie: string) => oauthCookieName(cookie, ctx.url);
      ctx.cookies.set(name(OAUTH_STATE_COOKIE), state, cookieOptions);
      ctx.cookies.set(
        name(OAUTH_CODE_VERIFIER_COOKIE),
        codeVerifier,
        cookieOptions,
      );
      if (input.link && ctx.session) {
        ctx.cookies.set(
          name(OAUTH_LINK_COOKIE),
          oauthLinkBinding(ctx.session.id),
          cookieOptions,
        );
      } else {
        ctx.cookies.delete(name(OAUTH_LINK_COOKIE), { path: '/', secure });
      }

      return { url };
    }),
  unlink: authedProcedure.mutation(async ({ ctx }) => {
    // Checked in the update so a concurrent change can't leave no way to log in.
    const result = await db
      .updateTable('user')
      .set({ oauthId: null })
      .where('id', '=', ctx.user.id)
      .where('password', 'is not', null)
      .executeTakeFirst();
    if (!result.numUpdatedRows) {
      throw new TRPCError({
        code: 'BAD_REQUEST',
        message: 'Set a password before unlinking',
      });
    }
    return true;
  }),
});
