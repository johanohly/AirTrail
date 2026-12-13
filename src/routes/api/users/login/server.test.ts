import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getUserWithPassword: vi.fn(),
  createSession: vi.fn(),
  verifyArgon2: vi.fn(),
}));

vi.mock('#lib/server/auth.ts', () => ({ lucia: {} }));
vi.mock('#lib/server/oauth/resume.ts', () => ({ postLoginTarget: () => '/' }));
vi.mock('#lib/server/utils/oauth-link-token.ts', () => ({
  linkOAuthAccountWithToken: vi.fn(),
}));
vi.mock('#lib/server/security/rate-limit.ts', () => ({
  checkRateLimit: () => ({ allowed: true }),
  RATE_LIMITS: {},
}));
vi.mock('#lib/server/utils/auth.ts', () => ({
  getUserWithPassword: mocks.getUserWithPassword,
  createSession: mocks.createSession,
}));
vi.mock('#lib/server/utils/hash.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('#lib/server/utils/hash.ts')>()),
  verifyArgon2: mocks.verifyArgon2,
}));

const { DUMMY_ARGON2_HASH } = await import('#lib/server/utils/hash.ts');
const { POST } = await import('./+server');

const login = () =>
  (POST as (event: object) => Promise<Response>)({
    cookies: { get: () => undefined, set: vi.fn(), delete: vi.fn() },
    request: new Request('http://airtrail.example/api/users/login', {
      method: 'POST',
      body: new URLSearchParams({ username: 'alice', password: 'guess' }),
    }),
  });

beforeEach(() => {
  mocks.getUserWithPassword.mockReset();
  mocks.createSession.mockReset();
  mocks.verifyArgon2.mockReset().mockResolvedValue(false);
});

describe('login', () => {
  it('verifies against the dummy hash for an unknown username', async () => {
    mocks.getUserWithPassword.mockResolvedValue(undefined);
    await login();
    expect(mocks.verifyArgon2).toHaveBeenCalledExactlyOnceWith(
      DUMMY_ARGON2_HASH,
      'guess',
    );
    expect(mocks.createSession).not.toHaveBeenCalled();
  });

  it('verifies against the dummy hash for an account with no password', async () => {
    mocks.getUserWithPassword.mockResolvedValue({ id: 'u1', password: null });
    // Even a match against the dummy must not sign in a password-less account.
    mocks.verifyArgon2.mockResolvedValue(true);
    await login();
    expect(mocks.verifyArgon2).toHaveBeenCalledExactlyOnceWith(
      DUMMY_ARGON2_HASH,
      'guess',
    );
    expect(mocks.createSession).not.toHaveBeenCalled();
  });

  it('verifies once against the real hash for a wrong password', async () => {
    mocks.getUserWithPassword.mockResolvedValue({ id: 'u1', password: 'hash' });
    await login();
    expect(mocks.verifyArgon2).toHaveBeenCalledExactlyOnceWith('hash', 'guess');
    expect(mocks.createSession).not.toHaveBeenCalled();
  });

  it('signs in with the right password', async () => {
    mocks.getUserWithPassword.mockResolvedValue({ id: 'u1', password: 'hash' });
    mocks.verifyArgon2.mockResolvedValue(true);
    await login();
    expect(mocks.createSession).toHaveBeenCalledOnce();
  });
});
