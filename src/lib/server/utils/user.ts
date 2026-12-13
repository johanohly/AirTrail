import type { Kysely } from 'kysely';
import type { z } from 'zod';

import type { DB } from '#lib/db/schema';
import type { PageUser, PublicUser, User } from '#lib/db/types.ts';
import type { AuthorizationContext } from '#lib/server/authorization/context.ts';
import { db } from '#lib/db/index.ts';
import { isAvatarManagedByOAuth } from '#lib/utils/avatar.ts';
import type { updatePreferencesSchema } from '#lib/zod/user.ts';

export { publicUserFields as publicUserSelect } from '#lib/db/types.ts';

export const publicUserQuery = (db: Kysely<DB>) =>
  db
    .selectFrom('user')
    .leftJoin('accessRole', 'accessRole.id', 'user.roleId')
    .select([
      'user.id',
      'user.username',
      'user.displayName',
      'user.roleId',
      'user.isOwner',
      'user.roleAssignmentSource',
      'user.avatarHash',
      'user.avatarSource',
      'user.distanceUnit',
      'user.windSpeedUnit',
      'user.temperatureUnit',
      'user.pressureUnit',
      'user.timeFormat',
      'user.dateFormat',
      'user.weekStartsOn',
      'user.flightTimeDisplay',
      'accessRole.name as roleName',
    ]);

export const toPublicUser = (user: PublicUser): PublicUser => {
  const {
    id,
    username,
    displayName,
    roleId,
    roleName,
    isOwner,
    roleAssignmentSource,
    avatarHash,
    avatarSource,
    distanceUnit,
    windSpeedUnit,
    temperatureUnit,
    pressureUnit,
    timeFormat,
    dateFormat,
    weekStartsOn,
    flightTimeDisplay,
  } = user;

  return {
    id,
    username,
    displayName,
    roleId,
    roleName,
    isOwner,
    roleAssignmentSource,
    avatarHash,
    avatarSource,
    distanceUnit,
    windSpeedUnit,
    temperatureUnit,
    pressureUnit,
    timeFormat,
    dateFormat,
    weekStartsOn,
    flightTimeDisplay,
  };
};

export const toPageUser = (
  user: User,
  authorization: AuthorizationContext,
  syncPicture: boolean,
): PageUser => ({
  id: user.id,
  username: user.username,
  displayName: user.displayName,
  roleId: authorization.roleId,
  roleName: authorization.roleName,
  isOwner: authorization.isOwner,
  roleAssignmentSource: authorization.roleAssignmentSource,
  avatarHash: user.avatarHash,
  avatarSource: user.avatarSource,
  distanceUnit: user.distanceUnit,
  windSpeedUnit: user.windSpeedUnit,
  temperatureUnit: user.temperatureUnit,
  pressureUnit: user.pressureUnit,
  timeFormat: user.timeFormat,
  dateFormat: user.dateFormat,
  weekStartsOn: user.weekStartsOn,
  flightTimeDisplay: user.flightTimeDisplay,
  hasOAuthLinked: Boolean(user.oauthId),
  hasPassword: user.hasPassword,
  avatarLocked: isAvatarManagedByOAuth(user, syncPicture),
});

/** An empty patch is a no-op rather than an `update "user" set` Postgres rejects. */
export const updateUserPreferences = async (
  userId: string,
  preferences: z.infer<typeof updatePreferencesSchema>,
) => {
  if (Object.keys(preferences).length === 0) return;
  await db
    .updateTable('user')
    .set(preferences)
    .where('id', '=', userId)
    .execute();
};
