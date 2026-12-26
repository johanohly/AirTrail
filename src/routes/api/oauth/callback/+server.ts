import { error, json } from '@sveltejs/kit';
import { generateId } from 'lucia';
import type { UserInfoResponse } from 'openid-client';
import { z } from 'zod';

import type { RequestHandler } from './$types';

import { db } from '#lib/db/index.ts';
import type { User } from '#lib/db/types.ts';
import { lucia } from '#lib/server/auth.ts';
import { postLoginTarget } from '#lib/server/oauth/resume.ts';
import { usernameFromProfile } from '#lib/server/oauth/username.ts';
import {
  resolveOAuthRole,
  updateOAuthManagedUserRole,
} from '#lib/server/authorization/oauth-role-mapping.ts';
import {
  createSession,
  getUserWithOAuthId,
  isSetup,
} from '#lib/server/utils/auth.ts';
import { syncOAuthPicture } from '#lib/server/utils/avatar.ts';
import { appConfig } from '#lib/server/utils/config.ts';
import {
  getOAuthProfile,
  OAUTH_CODE_VERIFIER_COOKIE,
  OAUTH_LINK_COOKIE,
  OAUTH_STATE_COOKIE,
  oauthCookieName,
  oauthLinkBinding,
} from '#lib/server/utils/oauth.ts';
import {
  createOAuthLinkToken,
  linkOAuthAccount,
} from '#lib/server/utils/oauth-link-token.ts';
import { usernameSchema } from '#lib/zod/user.ts';

const CallbackSchema = z.object({
  url: z.string().url(),
});

export const POST: RequestHandler = async ({
  cookies,
  request,
  locals,
  url: requestUrl,
}) => {
  const body = await request.json();
  const parsed = CallbackSchema.safeParse(body);
  if (!parsed.success) {
    return error(500, parsed.error.toString());
  }

  const { url } = parsed.data;
  const stateCookie = oauthCookieName(OAUTH_STATE_COOKIE, requestUrl);
  const verifierCookie = oauthCookieName(
    OAUTH_CODE_VERIFIER_COOKIE,
    requestUrl,
  );
  const linkCookie = oauthCookieName(OAUTH_LINK_COOKIE, requestUrl);

  const expectedState = cookies.get(stateCookie);
  if (!expectedState) {
    return error(400, 'OAuth state is missing');
  }

  const codeVerifier = cookies.get(verifierCookie);
  if (!codeVerifier) {
    return error(400, 'OAuth code verifier is missing');
  }

  const linkBinding = cookies.get(linkCookie);
  cookies.delete(stateCookie, { path: '/' });
  cookies.delete(verifierCookie, { path: '/' });
  cookies.delete(linkCookie, { path: '/' });

  // A signed-in callback links the provider account, so it must come from a
  // link flow this same session started in Settings.
  if (
    locals.user &&
    (!locals.session || linkBinding !== oauthLinkBinding(locals.session.id))
  ) {
    return error(
      400,
      'You are already signed in. To link an OAuth account, use Settings.',
    );
  }

  // Setup is what creates the owner, and it only runs while there are no
  // users. A provider sign-in before it would register an ordinary user and
  // close setup, leaving the instance without an owner.
  if (!locals.user && !(await isSetup())) {
    return error(409, 'Finish setting up AirTrail before signing in with SSO');
  }

  const config = await appConfig.get();
  if (!config) {
    return error(500, 'Failed to load config');
  }

  let profile: UserInfoResponse;
  let idTokenClaims: Record<string, unknown>;
  try {
    ({ profile, idTokenClaims } = await getOAuthProfile(
      url,
      expectedState,
      codeVerifier,
    ));
  } catch {
    return error(400, 'Invalid OAuth callback, please try again');
  }

  const { autoRegister } = config.oauth;

  let user: User | undefined = locals.user ?? undefined;

  // Case 1: User is already logged in (user triggered account linking)
  if (user) {
    if (user.oauthId) {
      return error(500, 'User is already linked to an account');
    }

    const linkResult = await linkOAuthAccount(user.id, profile.sub);
    if (!linkResult.success && linkResult.reason === 'duplicate_oauth') {
      return error(500, 'Account is already linked to another user');
    }
    if (!linkResult.success && linkResult.reason === 'invalid_token') {
      return error(500, 'Failed to link OAuth account');
    }
    if (!linkResult.success) {
      return error(500, 'User is already linked to an account');
    }
  }

  // Case 2: User is not logged in (user is logging in via OAuth)
  user ??= await db
    .selectFrom('user')
    .selectAll()
    .where('oauthId', '=', profile.sub)
    .executeTakeFirst();

  // Re-evaluate OAuth-managed users on every login when configured. A manual
  // role assignment changes the source to local and is never overwritten.
  if (user && user.roleAssignmentSource === 'oauth') {
    const resolved = await resolveOAuthRole(profile, idTokenClaims);
    if (resolved.mode === 'on_login' && user.roleId !== resolved.roleId) {
      const remappedUser = await updateOAuthManagedUserRole(
        user.id,
        resolved.roleId,
      );
      if (remappedUser) user = remappedUser;
    }
  }

  // Case 3: User has not logged in via OAuth before, but has an account.
  // preferred_username is only a hint; local password auth is required before linking.
  if (!user && profile.preferred_username) {
    const usernameUser = await getUserWithOAuthId(profile.preferred_username);
    if (usernameUser) {
      if (usernameUser.oauthId && usernameUser.oauthId !== profile.sub) {
        return error(
          500,
          'Username already taken, and is linked to another account',
        );
      }

      if (!usernameUser.oauthId) {
        const linkToken = await createOAuthLinkToken(
          usernameUser.id,
          profile.sub,
        );
        return json(
          {
            code: 'oauth_link_required',
            username: usernameUser.username,
            linkToken,
          },
          { status: 409 },
        );
      } else {
        user = usernameUser;
      }
    }
  }

  // Case 4: User has not logged in via OAuth before, and does not have an account
  if (!user) {
    if (!autoRegister) {
      return error(500, 'You do not have an AirTrail account');
    }

    const providedUsername = usernameFromProfile(profile);
    if (!providedUsername) {
      return error(
        400,
        'Your identity provider sent no username or verified email',
      );
    }

    const username = usernameSchema.safeParse(providedUsername);
    if (!username.success) {
      return error(
        400,
        username.error.issues[0]?.message ??
          'Username provided by OAuth provider is invalid',
      );
    }

    if (await getUserWithOAuthId(username.data)) {
      return error(
        409,
        `Username ${username.data} is taken, log in and link your account from Settings`,
      );
    }

    const displayName =
      profile.name ??
      `${profile.given_name || ''} ${profile.family_name || ''}`;
    const resolved = await resolveOAuthRole(profile, idTokenClaims);
    const roleAssignmentSource = resolved.mode === 'off' ? 'local' : 'oauth';
    user = await db
      .insertInto('user')
      .values({
        id: generateId(15),
        username: username.data,
        displayName,
        oauthId: profile.sub,
        roleId: resolved.roleId,
        roleAssignmentSource,
      })
      .returningAll()
      .executeTakeFirst();
  }

  if (!user) {
    return error(500, 'Failed to create user');
  }

  await createSession(lucia, user.id, cookies);
  // Not awaited: a slow picture host shouldn't hold up the login.
  void syncOAuthPicture(user, config.oauth.syncPicture, profile, idTokenClaims);
  return json({ success: true, redirectTo: postLoginTarget(cookies) });
};
