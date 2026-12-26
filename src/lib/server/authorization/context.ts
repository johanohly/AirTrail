import type { DatabaseConnection } from '#lib/db/types.ts';
import type { Transaction } from 'kysely';

import { db } from '#lib/db/index.ts';
import type { DB } from '#lib/db/schema.d.ts';
import type { Permission } from '#lib/authorization/permissions.ts';
import { isPermission } from '#lib/authorization/permissions.ts';
import {
  DEMO_DENIED_PERMISSIONS,
  isPublicDemo,
} from '#lib/server/demo/mode.ts';

export type AuthorizationContext = {
  userId: string;
  isOwner: boolean;
  roleId: string | null;
  roleName: string | null;
  roleAssignmentSource: 'local' | 'oauth';
  permissions: ReadonlySet<Permission>;
};

export type ClientAuthorization = Omit<AuthorizationContext, 'permissions'> & {
  permissions: Permission[];
};

const loadContext = async (
  userId: string,
  connection: DatabaseConnection,
  lock: boolean,
): Promise<AuthorizationContext | null> => {
  let userQuery = connection
    .selectFrom('user')
    .select(['id', 'isOwner', 'roleId', 'roleAssignmentSource'])
    .where('id', '=', userId);
  if (lock) userQuery = userQuery.forUpdate();
  const user = await userQuery.executeTakeFirst();
  if (!user) return null;

  let roleName: string | null = null;
  let grants: Array<{ permission: string }> = [];
  if (user.roleId) {
    let roleQuery = connection
      .selectFrom('accessRole')
      .select('name')
      .where('id', '=', user.roleId);
    if (lock) roleQuery = roleQuery.forUpdate();
    const role = await roleQuery.executeTakeFirst();
    if (!role) return null;
    roleName = role.name;
    grants = await connection
      .selectFrom('accessRolePermission')
      .select('permission')
      .where('roleId', '=', user.roleId)
      .execute();
  }

  return toContext({ ...user, roleName }, grants);
};

const toContext = (
  user: {
    id: string;
    isOwner: boolean;
    roleId: string | null;
    roleName: string | null;
    roleAssignmentSource: AuthorizationContext['roleAssignmentSource'];
  },
  grants: Array<{ permission: string }>,
): AuthorizationContext => ({
  userId: user.id,
  isOwner: user.isOwner,
  roleId: user.roleId,
  roleName: user.roleName,
  roleAssignmentSource: user.roleAssignmentSource,
  permissions: new Set(
    grants
      .map(({ permission }) => permission)
      .filter(isPermission)
      .filter(
        (permission) =>
          !isPublicDemo() || !DEMO_DENIED_PERMISSIONS.includes(permission),
      ),
  ),
});

/*
 * The per-request load: the user, role and grants in one query. Without the
 * row locks `loadContext` takes, three round trips buy nothing over one.
 */
export const loadAuthorizationContext = async (
  userId: string,
): Promise<AuthorizationContext | null> => {
  const rows = await db
    .selectFrom('user')
    .leftJoin('accessRole', 'accessRole.id', 'user.roleId')
    .leftJoin(
      'accessRolePermission',
      'accessRolePermission.roleId',
      'accessRole.id',
    )
    .select([
      'user.id',
      'user.isOwner',
      'user.roleId',
      'user.roleAssignmentSource',
      'accessRole.name as roleName',
      'accessRolePermission.permission',
    ])
    .where('user.id', '=', userId)
    .execute();
  const user = rows[0];
  if (!user) return null;
  // A role that no longer exists grants nothing, as in `loadContext`.
  if (user.roleId && user.roleName === null) return null;
  return toContext(
    user,
    rows.flatMap(({ permission }) => (permission ? [{ permission }] : [])),
  );
};

export const loadLockedAuthorizationContext = async (
  userId: string,
  transaction: Transaction<DB>,
) => loadContext(userId, transaction, true);

export const toClientAuthorization = (
  authorization: AuthorizationContext,
): ClientAuthorization => ({
  ...authorization,
  permissions: [...authorization.permissions],
});
