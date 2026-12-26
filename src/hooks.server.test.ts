import type { Handle } from '@sveltejs/kit/hooks';
import type { RequestEvent } from '@sveltejs/kit';
import { describe, expect, it, vi } from 'vitest';

// The real `sequence` needs SvelteKit's request store, which only exists
// inside the server runtime.
vi.mock('@sveltejs/kit/hooks', () => ({
  sequence:
    (...handlers: Handle[]): Handle =>
    ({ event, resolve }) =>
      handlers.reduceRight<(e: RequestEvent) => Promise<Response>>(
        (next, handler) => async (e) => handler({ event: e, resolve: next }),
        async (e) => resolve(e),
      )(event),
}));

vi.mock('#lib/server/auth.ts', () => ({ lucia: { sessionCookieName: 's' } }));
vi.mock('#lib/server/authorization/context.ts', () => ({}));
vi.mock('#lib/server/authorization/oauth-role-mapping-env.ts', () => ({}));
vi.mock('#lib/server/demo/mode.ts', () => ({ isPublicDemo: () => false }));
vi.mock('#lib/server/demo/seed.ts', () => ({}));
vi.mock('#lib/server/flight/backfill-durations.ts', () => ({}));
vi.mock('#lib/server/utils/airline.ts', () => ({}));
vi.mock('#lib/server/utils/auth.ts', () => ({}));
vi.mock('#lib/server/utils/track-distance.ts', () => ({}));
vi.mock('#lib/server/utils/config.ts', () => ({}));
vi.mock('#lib/server/utils/sync.ts', () => ({}));
vi.mock('#lib/server/utils/uploads.ts', () => ({}));
vi.mock('#lib/utils/data/airports/source.ts', () => ({}));

const { handle, isSessionlessRequest } = await import('./hooks.server');

const run = async (response: Response, pathname = '/oauth/consent') => {
  const url = new URL(`http://localhost${pathname}`);
  const event = {
    url,
    request: new Request(url),
    cookies: { get: () => undefined },
    locals: {},
  } as unknown as RequestEvent;
  return handle({ event, resolve: async () => response });
};

const html = (headers: Record<string, string> = {}) =>
  new Response('<!doctype html>', {
    headers: { 'Content-Type': 'text/html', ...headers },
  });

describe('frame protection', () => {
  it('leaves pages outside OAuth frameable', async () => {
    const response = await run(html(), '/flights');
    expect(response.headers.has('X-Frame-Options')).toBe(false);
    expect(response.headers.has('Content-Security-Policy')).toBe(false);
  });

  it('forbids framing OAuth pages', async () => {
    const response = await run(html());
    expect(response.headers.get('X-Frame-Options')).toBe('DENY');
    expect(response.headers.get('Content-Security-Policy')).toBe(
      "frame-ancestors 'none'",
    );
  });

  it('keeps a CSP the route already set', async () => {
    const response = await run(
      html({ 'Content-Security-Policy': "default-src 'self'" }),
    );
    expect(response.headers.get('Content-Security-Policy')).toBe(
      "default-src 'self'",
    );
    expect(response.headers.get('X-Frame-Options')).toBe('DENY');
  });

  it('leaves non-HTML responses alone', async () => {
    const csp = "default-src 'none'; style-src 'unsafe-inline'; sandbox";
    const response = await run(
      new Response('<svg/>', {
        headers: {
          'Content-Type': 'image/svg+xml',
          'Content-Security-Policy': csp,
        },
      }),
      '/api/uploads/airlines/1.svg',
    );
    expect(response.headers.get('Content-Security-Policy')).toBe(csp);
    expect(response.headers.has('X-Frame-Options')).toBe(false);
  });
});

describe('origin check', () => {
  const post = (headers: Record<string, string>) => {
    const url = new URL('http://airtrail.example:3001/api/users/setup');
    const event = {
      url,
      request: new Request(url, {
        method: 'POST',
        headers,
        body: new URLSearchParams({ username: 'owner' }),
      }),
      cookies: { get: () => undefined },
      locals: {},
    } as unknown as RequestEvent;
    return handle({ event, resolve: async () => new Response('ok') });
  };

  it('tells an enhanced form which ORIGIN it expected', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const response = await post({
      origin: 'http://192.168.1.20:3001',
      accept: 'application/json',
    });
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      message:
        "This address doesn't match AirTrail's ORIGIN (http://airtrail.example:3001)",
    });
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('set ORIGIN to it'),
    );
    warn.mockRestore();
  });

  it('answers a plain form with text', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const response = await post({ origin: 'http://192.168.1.20:3001' });
    expect(response.status).toBe(403);
    expect(await response.text()).toContain("doesn't match AirTrail's ORIGIN");
    warn.mockRestore();
  });

  it('lets a same-origin form through', async () => {
    const response = await post({ origin: 'http://airtrail.example:3001' });
    expect(await response.text()).toBe('ok');
  });
});

describe('sessionless requests', () => {
  it.each([
    '/api/ping',
    '/api/uploads/airlines/1.svg',
    '/api/users/abc/avatar/123',
    '/api/map-styles/airport/style.json',
  ])('skips the session lookup for GET %s', (pathname) => {
    expect(isSessionlessRequest('GET', pathname)).toBe(true);
  });

  it.each([
    ['POST', '/api/users/abc/avatar'],
    ['DELETE', '/api/users/abc/avatar'],
    ['GET', '/api/users/abc/avatar'],
    ['GET', '/api/map-styles/openaip/tiles/1/2/3'],
    ['GET', '/api/trpc/flight.list'],
    ['POST', '/api/uploads/airlines/1.svg'],
  ])('looks up the session for %s %s', (method, pathname) => {
    expect(isSessionlessRequest(method, pathname)).toBe(false);
  });

  it.each([
    ['GET', '/api/v1/me'],
    ['POST', '/api/v1/flights'],
    ['DELETE', '/api/mcp'],
    ['POST', '/oauth/token'],
  ])('skips the session lookup for CORS path %s %s', (method, pathname) => {
    expect(isSessionlessRequest(method, pathname)).toBe(true);
  });

  it('looks up the session for OAuth pages that need it', () => {
    expect(isSessionlessRequest('GET', '/oauth/authorize')).toBe(false);
    expect(isSessionlessRequest('POST', '/oauth/consent')).toBe(false);
  });

  it('gives a CORS path no user even with a session cookie', async () => {
    const url = new URL('http://localhost/api/v1/me');
    const event = {
      url,
      request: new Request(url, { headers: { Cookie: 's=session' } }),
      cookies: { get: () => 'session' },
      locals: {},
    } as unknown as RequestEvent;
    await handle({ event, resolve: async () => new Response('ok') });
    expect(event.locals.user).toBeNull();
    expect(event.locals.session).toBeNull();
  });
});
