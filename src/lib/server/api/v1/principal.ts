import { db } from '#lib/db/index.ts';
import {
  parseScopes,
  scopeSetCovers,
  type ApiScope,
} from '#lib/api/v1/scopes.ts';
import { toUserDto } from '#lib/api/v1/dto.ts';
import type { User } from '#lib/db/types.ts';
import {
  loadAuthorizationContext,
  type AuthorizationContext,
} from '#lib/server/authorization/context.ts';
import { hashSha256 } from '#lib/server/utils/hash.ts';

export type ApiCredential = {
  kind: 'apiKey' | 'oauth';
  scopes: ReadonlySet<ApiScope>;
};

export type ApiPrincipal = {
  user: Pick<User, 'id' | 'username' | 'displayName'>;
  authorization: AuthorizationContext;
  credential: ApiCredential;
};

const parseBearer = (request: Request) => {
  const value = request.headers.get('Authorization');
  if (!value) return null;
  const match = /^Bearer[ \t]+([^ \t]+)$/i.exec(value);
  return match?.[1] ?? null;
};

/**
 * Resolves the bearer credential. OAuth access tokens are accepted only for the
 * resource they were issued to; pass `null` to accept API keys alone.
 */
export const authenticateApiPrincipal = async (
  request: Request,
  resource: string | null,
): Promise<ApiPrincipal | null> => {
  const rawToken = parseBearer(request);
  if (!rawToken) return null;

  const hash = hashSha256(rawToken);
  const apiKey = await db
    .selectFrom('apiKey')
    .innerJoin('user', 'user.id', 'apiKey.userId')
    .select([
      'apiKey.id as keyId',
      'apiKey.scopes',
      'user.id as userId',
      'user.username',
      'user.displayName',
    ])
    .where('apiKey.key', '=', hash)
    .executeTakeFirst();

  if (apiKey) {
    const authorization = await loadAuthorizationContext(apiKey.userId);
    if (!authorization) return null;

    await db
      .updateTable('apiKey')
      .set({ lastUsed: new Date() })
      .where('id', '=', apiKey.keyId)
      .execute();

    return {
      user: toUserDto({ ...apiKey, id: apiKey.userId }),
      authorization,
      credential: {
        kind: 'apiKey',
        scopes: new Set(parseScopes(apiKey.scopes)),
      },
    };
  }

  if (resource === null) return null;
  const token = await db
    .selectFrom('oauthAccessToken')
    .innerJoin('user', 'user.id', 'oauthAccessToken.userId')
    .select([
      'oauthAccessToken.scopes',
      'user.id as userId',
      'user.username',
      'user.displayName',
    ])
    .where('oauthAccessToken.tokenHash', '=', hash)
    .where('oauthAccessToken.resource', '=', resource)
    .where('oauthAccessToken.expiresAt', '>', new Date())
    .where('oauthAccessToken.revokedAt', 'is', null)
    .executeTakeFirst();

  if (!token) return null;
  const authorization = await loadAuthorizationContext(token.userId);
  if (!authorization) return null;

  return {
    user: toUserDto({ ...token, id: token.userId }),
    authorization,
    credential: {
      kind: 'oauth',
      scopes: new Set(parseScopes(token.scopes)),
    },
  };
};

export const principalHasScope = (principal: ApiPrincipal, scope: ApiScope) =>
  scopeSetCovers(principal.credential.scopes, scope);
