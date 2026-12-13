import { beforeEach, describe, expect, it, vi } from 'vitest';

import { oauthLinkBinding } from '#lib/server/utils/oauth.ts';

const mocks = vi.hoisted(() => ({
  set: vi.fn(),
  delete: vi.fn(),
}));

vi.mock('#lib/db/index.ts', () => ({ db: {} }));
vi.mock('#lib/server/utils/config.ts', () => ({
  appConfig: { get: async () => ({ oauth: { enabled: true } }) },
}));
vi.mock('#lib/server/utils/oauth.ts', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getAuthorizeUrl: async () => ({
    codeVerifier: 'verifier',
    state: 'state',
    url: 'https://idp.example/authorize',
  }),
}));

const { oauthRouter } = await import('./oauth');

const caller = (session: { id: string } | null) =>
  oauthRouter.createCaller({
    url: new URL('https://airtrail.example/api/trpc/oauth.authorize'),
    cookies: { set: mocks.set, delete: mocks.delete },
    session,
    user: session ? { id: 'me' } : null,
    authorization: null,
  } as never);

const setCookies = () =>
  Object.fromEntries(
    mocks.set.mock.calls.map(([name, value]) => [name, value]),
  );

beforeEach(() => {
  mocks.set.mockReset();
  mocks.delete.mockReset();
});

describe('oauth.authorize', () => {
  it('sets __Host- prefixed flow cookies over https', async () => {
    await caller(null).authorize({
      redirect: 'https://airtrail.example/login',
    });

    expect(setCookies()).toEqual({
      '__Host-airtrail_oauth_state': 'state',
      '__Host-airtrail_oauth_code_verifier': 'verifier',
    });
    expect(mocks.delete).toHaveBeenCalledWith(
      '__Host-airtrail_oauth_link',
      expect.anything(),
    );
  });

  it('binds a link flow to the session that starts it', async () => {
    await caller({ id: 'my-session' }).authorize({
      redirect: 'https://airtrail.example/login',
      link: true,
    });

    expect(setCookies()['__Host-airtrail_oauth_link']).toBe(
      oauthLinkBinding('my-session'),
    );
  });

  it('refuses to start a link flow without a session', async () => {
    await expect(
      caller(null).authorize({
        redirect: 'https://airtrail.example/login',
        link: true,
      }),
    ).rejects.toThrow('UNAUTHORIZED');
    expect(mocks.set).not.toHaveBeenCalled();
  });
});
