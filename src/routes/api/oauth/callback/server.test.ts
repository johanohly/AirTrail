import { beforeEach, describe, expect, it, vi } from 'vitest';

import { oauthLinkBinding } from '#lib/server/utils/oauth.ts';

const mocks = vi.hoisted(() => ({
  getOAuthProfile: vi.fn(),
  linkOAuthAccount: vi.fn(),
  createSession: vi.fn(),
  isSetup: vi.fn(),
}));

vi.mock('#lib/db/index.ts', () => ({ db: {} }));
vi.mock('#lib/server/auth.ts', () => ({ lucia: {} }));
vi.mock('#lib/server/oauth/resume.ts', () => ({ postLoginTarget: () => '/' }));
vi.mock('#lib/server/utils/auth.ts', () => ({
  createSession: mocks.createSession,
  getUserWithOAuthId: vi.fn(),
  isSetup: mocks.isSetup,
}));
vi.mock('#lib/server/utils/avatar.ts', () => ({ syncOAuthPicture: vi.fn() }));
vi.mock('#lib/server/utils/config.ts', () => ({
  appConfig: { get: async () => ({ oauth: { autoRegister: false } }) },
}));
vi.mock('#lib/server/utils/oauth.ts', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getOAuthProfile: mocks.getOAuthProfile,
}));
vi.mock('#lib/server/utils/oauth-link-token.ts', () => ({
  createOAuthLinkToken: vi.fn(),
  linkOAuthAccount: mocks.linkOAuthAccount,
}));

const { POST } = await import('./+server');

const user = { id: 'victim', oauthId: null, roleAssignmentSource: 'local' };
const session = { id: 'victim-session' };

const callback = async ({
  origin = 'https://airtrail.example',
  cookies = {},
  signedIn = true,
}: {
  origin?: string;
  cookies?: Record<string, string>;
  signedIn?: boolean;
}) => {
  const response = await (POST as (event: object) => Promise<Response>)({
    url: new URL(`${origin}/api/oauth/callback`),
    request: new Request(`${origin}/api/oauth/callback`, {
      method: 'POST',
      body: JSON.stringify({ url: `${origin}/login?code=c&state=s` }),
    }),
    cookies: { get: (name: string) => cookies[name], delete: vi.fn() },
    locals: signedIn ? { user, session } : { user: null, session: null },
  }).catch((err: { status: number; body: { message: string } }) => err);
  return response instanceof Response
    ? { status: response.status, message: '' }
    : { status: response.status, message: response.body.message };
};

const flowCookies = {
  '__Host-airtrail_oauth_state': 's',
  '__Host-airtrail_oauth_code_verifier': 'v',
};

beforeEach(() => {
  mocks.getOAuthProfile
    .mockReset()
    .mockResolvedValue({ profile: { sub: 'attacker-sub' }, idTokenClaims: {} });
  mocks.linkOAuthAccount.mockReset().mockResolvedValue({ success: true });
  mocks.createSession.mockReset();
  mocks.isSetup.mockReset().mockResolvedValue(true);
});

describe('OAuth callback while signed in', () => {
  it('refuses to link a flow this session did not start', async () => {
    const result = await callback({ cookies: flowCookies });

    expect(result.status).toBe(400);
    expect(result.message).toContain('use Settings');
    expect(mocks.getOAuthProfile).not.toHaveBeenCalled();
    expect(mocks.linkOAuthAccount).not.toHaveBeenCalled();
  });

  it('refuses a link binding from another session', async () => {
    const result = await callback({
      cookies: {
        ...flowCookies,
        '__Host-airtrail_oauth_link': oauthLinkBinding('attacker-session'),
      },
    });

    expect(result.status).toBe(400);
    expect(mocks.linkOAuthAccount).not.toHaveBeenCalled();
  });

  it('links the account when this session started the flow', async () => {
    const result = await callback({
      cookies: {
        ...flowCookies,
        '__Host-airtrail_oauth_link': oauthLinkBinding(session.id),
      },
    });

    expect(result.status).toBe(200);
    expect(mocks.linkOAuthAccount).toHaveBeenCalledWith(
      'victim',
      'attacker-sub',
    );
  });
});

describe('OAuth flow cookies', () => {
  it('ignores unprefixed cookies over https', async () => {
    const result = await callback({
      signedIn: false,
      cookies: {
        airtrail_oauth_state: 's',
        airtrail_oauth_code_verifier: 'v',
      },
    });

    expect(result).toEqual({ status: 400, message: 'OAuth state is missing' });
  });

  it('uses plain cookie names over http', async () => {
    const result = await callback({
      origin: 'http://airtrail.local',
      cookies: {
        airtrail_oauth_state: 's',
        airtrail_oauth_code_verifier: 'v',
        airtrail_oauth_link: oauthLinkBinding(session.id),
      },
    });

    expect(result.status).toBe(200);
    expect(mocks.getOAuthProfile).toHaveBeenCalled();
  });
});

describe('OAuth sign-in before setup', () => {
  it('refuses a provider sign-in while the instance has no users', async () => {
    mocks.isSetup.mockResolvedValue(false);

    const result = await callback({ signedIn: false, cookies: flowCookies });

    expect(result.status).toBe(409);
    expect(result.message).toContain('setting up AirTrail');
    expect(mocks.getOAuthProfile).not.toHaveBeenCalled();
    expect(mocks.createSession).not.toHaveBeenCalled();
  });

  it('lets a provider sign-in continue once setup is done', async () => {
    // The mocked database stops the handler after the provider is asked.
    await callback({ signedIn: false, cookies: flowCookies }).catch(() => {});

    expect(mocks.isSetup).toHaveBeenCalled();
    expect(mocks.getOAuthProfile).toHaveBeenCalled();
  });

  it('skips the setup check for a signed-in link flow', async () => {
    mocks.isSetup.mockResolvedValue(false);

    const result = await callback({
      cookies: {
        ...flowCookies,
        '__Host-airtrail_oauth_link': oauthLinkBinding(session.id),
      },
    });

    expect(result.status).toBe(200);
    expect(mocks.isSetup).not.toHaveBeenCalled();
  });
});
