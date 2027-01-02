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

export const loadAuthorizationContext = async (
  userId: string,
  connection: DatabaseConnection = db,
): Promise<AuthorizationContext | null> => {
  const rows = await connection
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
  // A role that no longer exists grants nothing.
  if (user.roleId && user.roleName === null) return null;
  return {
    userId: user.id,
    isOwner: user.isOwner,
    roleId: user.roleId,
    roleName: user.roleName,
    roleAssignmentSource: user.roleAssignmentSource,
    permissions: new Set(
      rows
        .flatMap(({ permission }) => permission ?? [])
        .filter(isPermission)
        .filter(
          (permission) =>
            !isPublicDemo() || !DEMO_DENIED_PERMISSIONS.includes(permission),
        ),
    ),
  };
};

/*
 * For decisions made inside a transaction. The user and role are locked before
 * the load, so neither can change between the check and the write it allows.
 */
export const loadLockedAuthorizationContext = async (
  userId: string,
  transaction: Transaction<DB>,
) => {
  const user = await transaction
    .selectFrom('user')
    .select('roleId')
    .where('id', '=', userId)
    .forUpdate()
    .executeTakeFirst();
  if (user?.roleId) {
    await transaction
      .selectFrom('accessRole')
      .select('id')
      .where('id', '=', user.roleId)
      .forUpdate()
      .execute();
  }
  return loadAuthorizationContext(userId, transaction);
};

export const toClientAuthorization = (
  authorization: AuthorizationContext,
): ClientAuthorization => ({
  ...authorization,
  permissions: [...authorization.permissions],
});
