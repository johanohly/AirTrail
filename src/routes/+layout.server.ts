import { redirect } from '@sveltejs/kit';

import type { LayoutServerLoad } from './$types';

import { resolve } from '$app/paths';
import { trpcServer } from '#lib/server/server.ts';
import { appConfig } from '#lib/server/utils/config.ts';
import { hasPermission } from '#lib/server/authorization/authorize.ts';
import { ACCOUNTS, SWITCHABLE_ACCOUNTS } from '#lib/server/demo/accounts.ts';
import { demoSessionEndsAt, isPublicDemo } from '#lib/server/demo/mode.ts';
import { toClientAuthorization } from '#lib/server/authorization/context.ts';
import { listDirectoryUsers } from '#lib/server/authorization/users.ts';
import { toPageUser } from '#lib/server/utils/user.ts';

export const load = async (event: Parameters<LayoutServerLoad>[0]) => {
  if (
    (!event.locals.user || !event.locals.session) &&
    event.route.id !== '/(auth)/login' &&
    event.route.id !== '/(auth)/setup' &&
    event.route.id !== '/share/[slug]'
  ) {
    return redirect(302, resolve('login'));
  }

  const config = await appConfig.getClientConfig();
  const authorization = event.locals.authorization;
  const canReadDirectory = authorization
    ? hasPermission(authorization, 'users.directory.read')
    : false;

  return {
    trpc: await trpcServer.hydrateToClient(event),
    user:
      event.locals.user && authorization
        ? toPageUser(
            event.locals.user,
            authorization,
            config?.oauth.syncPicture ?? false,
          )
        : null,
    authorization: authorization ? toClientAuthorization(authorization) : null,
    users:
      canReadDirectory && authorization
        ? await listDirectoryUsers(authorization)
        : [],
    appConfig: {
      config,
      configured: appConfig.configured,
      envConfigured: appConfig.envConfigured,
    },
    demo: isPublicDemo()
      ? {
          endsAt: demoSessionEndsAt()?.toISOString() ?? null,
          accounts: SWITCHABLE_ACCOUNTS.map((key) => ({
            key,
            ...ACCOUNTS[key],
          })),
        }
      : null,
  };
};
