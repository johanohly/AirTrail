import { describe, expect, it, vi } from 'vitest';

vi.mock('#lib/server/utils/config.ts', () => ({
  appConfig: {
    get: async () => ({ integrations: { openAipKey: 'test-key' } }),
  },
}));

const { GET } = await import('./+server');

const cacheControl = async (upstream: Response) => {
  const response = await (GET as (event: object) => Promise<Response>)({
    locals: { user: { id: 'me' } },
    params: { z: '1', x: '1', y: '1' },
    fetch: async () => upstream,
  });
  return response.headers.get('cache-control');
};

describe('OpenAIP tile caching', () => {
  it('caches tiles', async () => {
    expect(await cacheControl(new Response('tile'))).toContain('max-age=300');
  });

  it.each([204, 404])('caches a %i', async (status) => {
    expect(await cacheControl(new Response(null, { status }))).toContain(
      'max-age=300',
    );
  });

  it.each([403, 429, 503])('does not cache a %i', async (status) => {
    expect(await cacheControl(new Response(null, { status }))).toBe(
      'private, no-store',
    );
  });
});
