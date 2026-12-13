import { error, redirect } from '@sveltejs/kit';

import type { RequestHandler } from './$types';

import { lucia } from '#lib/server/auth.ts';
import { deleteSession } from '#lib/server/utils/auth.ts';

export const POST: RequestHandler = async (event) => {
  if (!event.locals.session) {
    return error(401, 'Unauthorized');
  }

  await deleteSession(lucia, event.locals.session.id, event.cookies);

  // Skip OAuth auto-login, or the provider's session signs the user straight
  // back in.
  redirect(302, '/login?autoLogin=false');
};
