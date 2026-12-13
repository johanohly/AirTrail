import { sql } from 'kysely';
import { generateId } from 'lucia';
import { actionResult, superValidate } from 'sveltekit-superforms';
import { zod4 as zod } from 'sveltekit-superforms/adapters';

import type { RequestHandler } from './$types';

import { db } from '#lib/db/index.ts';
import { lucia } from '#lib/server/auth.ts';
import { createSession, createUser } from '#lib/server/utils/auth.ts';
import { hashArgon2 } from '#lib/server/utils/hash.ts';
import { signUpSchema } from '#lib/zod/auth.ts';

export const POST: RequestHandler = async ({ cookies, request }) => {
  const form = await superValidate(request, zod(signUpSchema));
  if (!form.valid) {
    return actionResult('failure', { form });
  }

  const { username, password, displayName, ...preferences } = form.data;
  const userId = generateId(15);

  // Setup is open exactly while the instance has no users, as `isSetup` reads
  // it, and the table lock keeps two concurrent requests from both getting in.
  const outcome = await db.transaction().execute(async (trx) => {
    await sql`LOCK TABLE "user" IN SHARE ROW EXCLUSIVE MODE`.execute(trx);
    const existing = await trx
      .selectFrom('user')
      .select('id')
      .limit(1)
      .executeTakeFirst();
    if (existing) return 'already_setup';

    const created = await createUser({
      id: userId,
      username,
      password: await hashArgon2(password),
      displayName,
      roleId: null,
      preferences,
      isOwner: true,
      connection: trx,
    });
    return created ? 'created' : 'failed';
  });

  if (outcome === 'already_setup') {
    form.message = { type: 'error', text: 'AirTrail is already set up' };
    return actionResult('failure', { form });
  }
  if (outcome === 'failed') {
    form.message = { type: 'error', text: 'Failed to create user' };
    return actionResult('failure', { form });
  }

  await createSession(lucia, userId, cookies);

  return actionResult('redirect', '/', 303);
};
