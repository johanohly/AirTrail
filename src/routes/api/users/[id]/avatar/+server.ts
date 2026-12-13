import { json } from '@sveltejs/kit';

import type { RequestHandler } from './$types';

import { db } from '#lib/db/index.ts';
import { loadLockedAuthorizationContext } from '#lib/server/authorization/context.ts';
import {
  canActOnUser,
  hasUserChangePermissions,
} from '#lib/server/authorization/users.ts';
import { isPublicDemo } from '#lib/server/demo/mode.ts';
import {
  AvatarError,
  avatarHash,
  processAvatar,
  writeAvatar,
} from '#lib/server/utils/avatar.ts';
import { appConfig } from '#lib/server/utils/config.ts';
import { isAvatarManagedByOAuth } from '#lib/utils/avatar.ts';

type Outcome = 'ok' | 'forbidden' | 'not_found' | 'managed';

const fail = (error: string, status: number) => json({ error }, { status });

/** The acting user's id, or the response that turns the request away. */
const actorOf = (locals: App.Locals) => {
  const actorId = locals.authorization?.userId;
  if (!actorId) return fail('Not logged in', 401);
  if (isPublicDemo()) {
    return fail('Pictures cannot be changed in the demo', 403);
  }
  return actorId;
};

/*
 * Your own picture needs no permission, the same as your display name.
 * Another user's needs `users.update` and the same "can act on this user"
 * check as editing their profile. A picture synced from the identity
 * provider can't be replaced, but an admin may remove one, for example an
 * inappropriate one; the next login copies it again.
 */
const changeAvatar = async (
  actorId: string,
  userId: string,
  avatar: { data: Buffer; hash: string } | null,
): Promise<Outcome> => {
  const syncPicture = (await appConfig.get())?.oauth.syncPicture ?? false;
  return db.transaction().execute(async (trx) => {
    const actor = await loadLockedAuthorizationContext(actorId, trx);
    if (!actor) return 'forbidden';
    const self = userId === actor.userId;
    if (
      !self &&
      !hasUserChangePermissions(actor, { profile: true, role: false })
    ) {
      return 'forbidden';
    }

    const target = await trx
      .selectFrom('user')
      .select(['id', 'isOwner', 'roleId', 'oauthId'])
      .where('id', '=', userId)
      .forUpdate()
      .executeTakeFirst();
    if (!target) return 'not_found';
    if (!self && !(await canActOnUser(actor, target, trx))) return 'forbidden';
    if (isAvatarManagedByOAuth(target, syncPicture) && (avatar || self)) {
      return 'managed';
    }

    await writeAvatar(
      trx,
      target.id,
      avatar ? { ...avatar, source: 'upload' } : null,
    );
    return 'ok';
  });
};

const respond = (outcome: Outcome, body: Record<string, unknown>) => {
  switch (outcome) {
    case 'ok':
      return json(body);
    case 'not_found':
      return fail('User not found', 404);
    case 'managed':
      return fail('This picture is managed by the identity provider', 403);
    case 'forbidden':
      return fail('Unauthorized', 403);
  }
};

/** Sets the picture from a multipart `file`. */
export const POST: RequestHandler = async ({ locals, params, request }) => {
  const actorId = actorOf(locals);
  if (actorId instanceof Response) return actorId;

  const file = (await request.formData()).get('file');
  if (!(file instanceof File)) return fail('Missing file', 400);

  let data: Buffer;
  try {
    data = await processAvatar(new Uint8Array(await file.arrayBuffer()));
  } catch (err) {
    if (err instanceof AvatarError) return fail(err.message, 400);
    throw err;
  }

  const hash = avatarHash(data);
  const outcome = await changeAvatar(actorId, params.id, { data, hash });
  return respond(outcome, { avatarHash: hash });
};

export const DELETE: RequestHandler = async ({ locals, params }) => {
  const actorId = actorOf(locals);
  if (actorId instanceof Response) return actorId;

  const outcome = await changeAvatar(actorId, params.id, null);
  return respond(outcome, { avatarHash: null });
};
