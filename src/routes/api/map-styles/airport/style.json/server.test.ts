import { afterEach, describe, expect, it, vi } from 'vitest';

import { mapConfigSchema } from '#lib/zod/config.ts';

const mocks = vi.hoisted(() => ({
  config: {} as Record<string, unknown>,
}));

vi.mock('#lib/server/utils/config.ts', () => ({
  appConfig: {
    get: async () => ({ map: mapConfigSchema.parse(mocks.config) }),
  },
}));

const { GET } = await import('./+server');

const providerStyle = { version: 8, sources: {}, layers: [] };

const getStyle = (fetchFn: () => Promise<Response>) =>
  (GET as (event: object) => Promise<Response>)({
    fetch: fetchFn,
    url: new URL('https://airtrail.example/api/map-styles/airport/style.json'),
  });

afterEach(() => {
  mocks.config = {};
  vi.restoreAllMocks();
});

describe('airport map style caching', () => {
  it('does not cache the blank fallback of a provider outage', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});

    const outage = await getStyle(async () => {
      throw new TypeError('fetch failed');
    });
    expect(outage.headers.get('x-airtrail-basemap-fallback')).toBe('local');
    expect(outage.headers.get('cache-control')).toBe('private, no-store');

    const recovered = await getStyle(async () => Response.json(providerStyle));
    expect(recovered.headers.get('x-airtrail-basemap-fallback')).toBeNull();
    expect(recovered.headers.get('cache-control')).toContain('max-age=300');
  });

  it('does not cache the style of a stand-in provider', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    // Fails without a request, as its API key is missing.
    mocks.config = { provider: 'carto' };

    const response = await getStyle(async () => Response.json(providerStyle));
    expect(response.headers.get('x-airtrail-basemap-fallback')).toBe(
      'openfreemap',
    );
    expect(response.headers.get('cache-control')).toBe('private, no-store');
  });
});
