import { json, text } from '@sveltejs/kit';
import { sequence, type Handle, type ServerInit } from '@sveltejs/kit/hooks';
import type { Cookie } from 'lucia';

import '#lib/zod/setup.ts';
import {
  corsPreflight,
  isCorsPath,
  withCorsHeaders,
} from '#lib/server/security/cors.ts';
import { isCrossSiteFormPost } from '#lib/server/security/csrf.ts';
import { lucia } from '#lib/server/auth.ts';
import { loadAuthorizationContext } from '#lib/server/authorization/context.ts';
import { applyOAuthRoleMappingEnv } from '#lib/server/authorization/oauth-role-mapping-env.ts';
import { demoMode, isPublicDemo } from '#lib/server/demo/mode.ts';
import { seedDemo } from '#lib/server/demo/seed.ts';
import { backfillDurations } from '#lib/server/flight/backfill-durations.ts';
import { validateAirlineIcons } from '#lib/server/utils/airline.ts';
import { isSetup } from '#lib/server/utils/auth.ts';
import { backfillTrackDistances } from '#lib/server/utils/track-distance.ts';
import { appConfig } from '#lib/server/utils/config.ts';
import {
  ensureInitialDataSync,
  syncAirlineIcons,
} from '#lib/server/utils/sync.ts';
import { uploadManager } from '#lib/server/utils/uploads.ts';
import { ensureAirports } from '#lib/utils/data/airports/source.ts';

async function loadConfig() {
  await appConfig.get();
  await appConfig.loadFromEnv();
  await applyOAuthRoleMappingEnv();
}

export const init: ServerInit = async () => {
  try {
    await loadConfig();
  } catch (err) {
    console.error('Error loading app config from .env:', err);
    process.exit(-1);
  }

  // The first start downloads the airport list. If that fails, start
  // without it rather than not starting.
  try {
    await ensureAirports();
  } catch (err) {
    // The demo seed needs airports, and a half-seeded demo is never seeded
    // again, so a demo instance still refuses to start.
    if (demoMode() !== 'off') throw err;
    console.error(
      'Error loading airports. If none were saved, the next start tries again; otherwise use Settings, Data, Airport Source, Check for updates.',
      err,
    );
  }
  await uploadManager.init();
  await ensureInitialDataSync();
  await validateAirlineIcons();
  await syncAirlineIcons({ onlyIfNoIcons: true });
  backfillTrackDistances().catch((err) =>
    console.error('Error measuring flight track distances:', err),
  );
  backfillDurations().catch((err) =>
    console.error('Error filling in missing flight durations:', err),
  );

  if (demoMode() !== 'off' && !(await isSetup())) {
    console.log('Seeding the demo...');
    const { flights } = await seedDemo();
    console.log(`Demo seeded with ${flights} flights.`);
  }
};

// Demo instances are throwaway copies that search engines shouldn't index.
const demoHandle: Handle = async ({ event, resolve }) => {
  const response = await resolve(event);
  if (isPublicDemo()) response.headers.set('X-Robots-Tag', 'noindex, nofollow');
  return response;
};

const corsHandle: Handle = async ({ event, resolve }) => {
  if (!isCorsPath(event.url.pathname)) return resolve(event);
  if (event.request.method === 'OPTIONS') return corsPreflight();
  return withCorsHeaders(await resolve(event));
};

const csrfHandle: Handle = async ({ event, resolve }) => {
  const { request, url } = event;
  const origin = request.headers.get('origin');
  if (
    !isCrossSiteFormPost({
      method: request.method,
      pathname: url.pathname,
      contentType: request.headers.get('content-type'),
      origin,
      expectedOrigin: url.origin,
    })
  ) {
    return resolve(event);
  }

  // The usual reason a real user lands here is an ORIGIN that doesn't match
  // the address they open AirTrail at, so the log says how to fix that.
  console.warn(
    origin
      ? `Blocked a ${request.method} to ${url.pathname} from ${origin}, but AirTrail expects ${url.origin}. If you open AirTrail at ${origin}, set ORIGIN to it.`
      : `Blocked a ${request.method} to ${url.pathname} without an Origin header.`,
  );
  const message = `This address doesn't match AirTrail's ORIGIN (${url.origin})`;
  // `use:enhance` asks for JSON and shows the message; a plain form gets text.
  if (request.headers.get('accept') === 'application/json') {
    return json({ message }, { status: 403 });
  }
  return text(message, { status: 403 });
};

/*
 * GET routes that never read the session. The lookup costs five queries,
 * which each airline icon, avatar and map style request would otherwise pay.
 * A route added here must not read `locals`.
 */
const SESSIONLESS_GET_PATHS = [
  /^\/api\/ping$/,
  /^\/api\/uploads\//,
  /^\/api\/users\/[^/]+\/avatar\/[^/]+$/,
  /^\/api\/map-styles\/airport\/style\.json$/,
];

/*
 * CORS paths never get the session either. Any origin may call them and they
 * skip the CSRF check, so a route there that read `locals` would act with the
 * user's cookie on behalf of any website. Without a session it fails closed.
 */
export const isSessionlessRequest = (method: string, pathname: string) =>
  isCorsPath(pathname) ||
  (method === 'GET' &&
    SESSIONLESS_GET_PATHS.some((pattern) => pattern.test(pathname)));

const authHandle: Handle = async ({ event, resolve }) => {
  const sessionId = isSessionlessRequest(
    event.request.method,
    event.url.pathname,
  )
    ? undefined
    : event.cookies.get(lucia.sessionCookieName);
  if (!sessionId) {
    event.locals.user = null;
    event.locals.session = null;
    event.locals.authorization = null;
    return resolve(event);
  }

  const { session, user } = await lucia.validateSession(sessionId);
  let sessionCookie: Cookie | undefined;
  if (session?.fresh) {
    sessionCookie = lucia.createSessionCookie(session.id);
  }
  if (!session) {
    sessionCookie = lucia.createBlankSessionCookie();
  }
  if (sessionCookie) {
    event.cookies.set(sessionCookie.name, sessionCookie.value, {
      path: '.',
      ...sessionCookie.attributes,
    });
  }

  event.locals.user = user;
  event.locals.session = session;
  event.locals.authorization = user
    ? await loadAuthorizationContext(user.id)
    : null;
  return resolve(event);
};

/*
 * The OAuth consent page grants access in one click, so no other site may
 * frame it. The rest of the app stays frameable for dashboards that embed it.
 * A route that sets its own CSP is left alone.
 */
const frameDenyHandle: Handle = async ({ event, resolve }) => {
  const response = await resolve(event);
  if (
    !event.url.pathname.startsWith('/oauth/') ||
    !response.headers.get('Content-Type')?.startsWith('text/html')
  ) {
    return response;
  }

  response.headers.set('X-Frame-Options', 'DENY');
  if (!response.headers.has('Content-Security-Policy')) {
    response.headers.set('Content-Security-Policy', "frame-ancestors 'none'");
  }
  return response;
};

/*
 * https://github.com/sveltejs/kit/issues/11084
 * Fixed in sveltekit v3, by gating Link header generation behind config.kit.output.linkHeaderPreload
 */
const dropExcessiveLinkHeaderHandle: Handle = async ({ event, resolve }) => {
  const response = await resolve(event);

  if (Number(response.headers.get('Link')?.length) > 3700) {
    response.headers.delete('Link');
  }
  return response;
};

export const handle: Handle = sequence(
  corsHandle,
  csrfHandle,
  authHandle,
  demoHandle,
  frameDenyHandle,
  dropExcessiveLinkHeaderHandle,
);
