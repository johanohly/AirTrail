import {
  isPermission,
  permissionsStrictlyInclude,
  type Permission,
} from '#lib/authorization/permissions.ts';
import { db } from '#lib/db/index.ts';
import type { DatabaseConnection, DirectoryUser } from '#lib/db/types.ts';
import { appConfig } from '#lib/server/utils/config.ts';
import { publicUserQuery } from '#lib/server/utils/user.ts';
import { isAvatarManagedByOAuth } from '#lib/utils/avatar.ts';
import type { AuthorizationContext } from './context';
import { getRolePermissions } from './roles';
import { hasPermission } from './authorize';

type ManageableUser = { isOwner: boolean; roleId: string | null };

export const hasUserChangePermissions = (
  authorization: AuthorizationContext,
  changes: { profile: boolean; role: boolean },
) =>
  (!changes.profile || hasPermission(authorization, 'users.update')) &&
  (!changes.role || hasPermission(authorization, 'users.roles.assign'));

export const canActOnUser = async (
  authorization: AuthorizationContext,
  target: ManageableUser,
  connection: DatabaseConnection = db,
) => {
  if (target.isOwner) return false;
  if (authorization.isOwner) return true;
  if (!target.roleId) return false;

  const targetPermissions = await getRolePermissions(target.roleId, connection);
  return canActOnUserWithPermissions(authorization, target, targetPermissions);
};

export const canActOnUserWithPermissions = (
  authorization: AuthorizationContext,
  target: ManageableUser,
  targetPermissions: Iterable<Permission>,
) => {
  if (target.isOwner) return false;
  if (authorization.isOwner) return true;
  if (!target.roleId) return false;

  return permissionsStrictlyInclude(
    authorization.permissions,
    targetPermissions,
  );
};

export const listDirectoryUsers = async (
  authorization: AuthorizationContext,
  connection: DatabaseConnection = db,
): Promise<DirectoryUser[]> => {
  const [users, grants, config] = await Promise.all([
    publicUserQuery(connection).select('user.oauthId').execute(),
    connection.selectFrom('accessRolePermission').selectAll().execute(),
    appConfig.get(),
  ]);
  const syncPicture = config?.oauth.syncPicture ?? false;
  const permissionsByRole = new Map<string, Permission[]>();
  for (const grant of grants) {
    if (!isPermission(grant.permission)) continue;
    const permissions = permissionsByRole.get(grant.roleId) ?? [];
    permissions.push(grant.permission);
    permissionsByRole.set(grant.roleId, permissions);
  }

  return users.map(({ oauthId, ...user }) => ({
    ...user,
    canManage: canActOnUserWithPermissions(
      authorization,
      user,
      user.roleId ? (permissionsByRole.get(user.roleId) ?? []) : [],
    ),
    avatarLocked: isAvatarManagedByOAuth({ oauthId }, syncPicture),
  }));
};
