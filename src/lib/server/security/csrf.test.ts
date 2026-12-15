import { loadConfigFromFile, type Plugin } from 'vite';
import { describe, expect, it } from 'vitest';

import { CSRF_EXEMPT_PATHS, isCrossSiteFormPost } from './csrf';

const request = (
  overrides: Partial<Parameters<typeof isCrossSiteFormPost>[0]>,
) =>
  isCrossSiteFormPost({
    method: 'POST',
    pathname: '/api/flight/save/form',
    contentType: 'application/x-www-form-urlencoded',
    origin: null,
    expectedOrigin: 'https://airtrail.example',
    ...overrides,
  });

describe('cross-site form post detection', () => {
  it('blocks a form post with no Origin', () => {
    expect(request({})).toBe(true);
  });

  it('blocks a form post from another origin', () => {
    expect(request({ origin: 'https://evil.example' })).toBe(true);
  });

  it('allows a same-origin form post', () => {
    expect(request({ origin: 'https://airtrail.example' })).toBe(false);
  });

  it('ignores content types a form cannot produce', () => {
    expect(request({ contentType: 'application/json' })).toBe(false);
  });

  it('matches the content type ignoring parameters and case', () => {
    expect(request({ contentType: 'Multipart/Form-Data; boundary=abc' })).toBe(
      true,
    );
  });

  it('blocks a cross-site post with no content type', () => {
    expect(
      request({
        pathname: '/log-out',
        contentType: null,
        origin: 'https://evil.example',
      }),
    ).toBe(true);
    expect(request({ method: 'DELETE', contentType: '', origin: 'null' })).toBe(
      true,
    );
  });

  it('allows a same-origin post with no content type', () => {
    expect(
      request({
        pathname: '/log-out',
        contentType: null,
        origin: 'https://airtrail.example',
      }),
    ).toBe(false);
  });

  it('allows a non-browser request with no content type or Origin', () => {
    expect(request({ method: 'DELETE', contentType: null })).toBe(false);
  });

  it('ignores safe methods', () => {
    expect(request({ method: 'GET' })).toBe(false);
    expect(request({ method: 'HEAD' })).toBe(false);
  });

  /*
   * The whole reason the built-in check had to be replaced. If these ever start
   * returning true again, every non-browser OAuth client breaks with a 403 that
   * only reproduces in a production build.
   */
  it.each([...CSRF_EXEMPT_PATHS])('allows %s without an Origin', (pathname) => {
    expect(request({ pathname })).toBe(false);
    expect(request({ pathname, origin: 'https://evil.example' })).toBe(false);
  });

  /*
   * These take bearer or client credentials only, and CORS lets any origin
   * call them, so a browser client on another origin has to get through.
   */
  it.each([
    ['DELETE', '/api/v1/flights/1'],
    ['POST', '/api/v1/flights/1/lookup'],
    ['POST', '/api/mcp'],
  ])('allows a bodyless cross-origin %s to %s', (method, pathname) => {
    expect(
      request({
        method,
        pathname,
        contentType: null,
        origin: 'https://other.example',
      }),
    ).toBe(false);
  });

  it('still blocks a bodyless cross-origin post to a cookie endpoint', () => {
    expect(
      request({
        method: 'DELETE',
        pathname: '/api/flight/delete',
        contentType: null,
        origin: 'https://other.example',
      }),
    ).toBe(true);
  });
});

describe('sveltekit configuration', () => {
  it('disables the built-in origin check this replaces', async () => {
    const loaded = await loadConfigFromFile(
      { command: 'build', mode: 'production' },
      'vite.config.ts',
    );
    const plugins: unknown[] = [];
    const collect = async (option: unknown): Promise<void> => {
      const value = await option;
      if (Array.isArray(value)) {
        for (const item of value) await collect(item);
      } else {
        plugins.push(value);
      }
    };
    await collect(loaded?.config.plugins);
    const kit = plugins.find(
      (plugin): plugin is Plugin =>
        (plugin as Plugin | null)?.name === 'vite-plugin-sveltekit-setup',
    );
    // `'*'` is how SvelteKit 3 turns its form origin check off.
    expect(kit?.api.options.csrf.trustedOrigins).toEqual(['*']);
  });
});
