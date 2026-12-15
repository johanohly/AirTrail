/*
 * SvelteKit's origin check, reimplemented because the built-in one (turned off
 * in vite.config.ts) runs before routing with no way to exempt a route. The
 * OAuth token and revocation endpoints must accept form POSTs from non-browser
 * clients, which send no Origin (RFC 6749 3.2, 4.1.3). They authenticate from
 * the request body and never read cookies, so exempting them leaves no ambient
 * authority to borrow; every cookie-authenticated form endpoint stays checked.
 * The same holds for every CORS path (`cors.ts`): none reads cookies (they
 * take bearer or client credentials, or none at all) and any origin may call
 * them, so a cross-origin browser client that passed the preflight must not
 * be stopped here.
 *
 * SvelteKit's remote-function origin check is not affected by the option. The
 * app uses no `$app/remote`; adopting it would need the same exemption.
 */

import { isCorsPath } from '#lib/server/security/cors.ts';
import { mediaType } from '#lib/server/utils/http.ts';

/** Content types a browser can produce from a plain form, per SvelteKit. */
const FORM_CONTENT_TYPES = new Set([
  'application/x-www-form-urlencoded',
  'multipart/form-data',
  'text/plain',
]);

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export const CSRF_EXEMPT_PATHS = new Set(['/oauth/token', '/oauth/revoke']);

export const isCrossSiteFormPost = (request: {
  method: string;
  pathname: string;
  contentType: string | null;
  origin: string | null;
  expectedOrigin: string;
}) => {
  if (CSRF_EXEMPT_PATHS.has(request.pathname)) return false;
  if (isCorsPath(request.pathname)) return false;
  if (!MUTATING_METHODS.has(request.method)) return false;
  const type = mediaType(request.contentType);
  // A bodyless `fetch` or `sendBeacon` needs no preflight either. Browsers
  // always send an Origin with these, so a missing one marks a non-browser
  // client, such as a bearer-token `DELETE`, which has no cookie to borrow.
  if (type === '') {
    return request.origin !== null && request.origin !== request.expectedOrigin;
  }
  if (!FORM_CONTENT_TYPES.has(type)) return false;
  return request.origin !== request.expectedOrigin;
};
