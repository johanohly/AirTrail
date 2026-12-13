import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  invalidateUserSessions: vi.fn(),
  createSession: vi.fn(),
  numUpdatedRows: 1n,
}));

vi.mock('#lib/db/index.ts', () => ({
  db: {
    updateTable: () => ({
      set: () => ({
        where: () => ({
          executeTakeFirst: async () => ({
            numUpdatedRows: mocks.numUpdatedRows,
          }),
        }),
      }),
    }),
  },
}));
vi.mock('#lib/server/demo/mode.ts', () => ({ isPublicDemo: () => false }));
vi.mock('#lib/server/auth.ts', () => ({
  lucia: {
    invalidateUserSessions: mocks.invalidateUserSessions,
    createSession: mocks.createSession,
    createSessionCookie: (id: string) => ({
      name: 'auth_session',
      value: id,
      attributes: {},
    }),
  },
}));
vi.mock('#lib/server/utils/auth.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('#lib/server/utils/auth.ts')>()),
  getUserPasswordHash: async () => 'current-hash',
}));
vi.mock('#lib/server/utils/hash.ts', () => ({
  hashArgon2: async () => 'new-hash',
  verifyArgon2: async (_hash: string, password: string) =>
    password === 'current-password',
}));

const { POST } = await import('./+server');

const editPassword = (currentPassword: string) => {
  const cookies = { set: vi.fn() };
  const response = (POST as (event: object) => Promise<Response>)({
    cookies,
    locals: { user: { id: 'alice' } },
    request: new Request('http://airtrail.example/api/users/edit-password', {
      method: 'POST',
      body: new URLSearchParams({
        currentPassword,
        newPassword: 'new-password',
        confirmPassword: 'new-password',
      }),
    }),
  });
  return { cookies, response };
};

beforeEach(() => {
  mocks.invalidateUserSessions.mockReset();
  mocks.createSession.mockReset().mockResolvedValue({ id: 'fresh' });
  mocks.numUpdatedRows = 1n;
});

describe('edit password', () => {
  it('signs out every session and gives the caller a fresh one', async () => {
    const { cookies, response } = editPassword('current-password');
    await response;
    expect(mocks.invalidateUserSessions).toHaveBeenCalledExactlyOnceWith(
      'alice',
    );
    expect(mocks.createSession).toHaveBeenCalledExactlyOnceWith('alice', {});
    expect(
      mocks.invalidateUserSessions.mock.invocationCallOrder[0],
    ).toBeLessThan(mocks.createSession.mock.invocationCallOrder[0]!);
    expect(cookies.set).toHaveBeenCalledWith(
      'auth_session',
      'fresh',
      expect.anything(),
    );
  });

  it('keeps sessions when the current password is wrong', async () => {
    await editPassword('wrong-password').response;
    expect(mocks.invalidateUserSessions).not.toHaveBeenCalled();
  });

  it('keeps sessions when the update fails', async () => {
    mocks.numUpdatedRows = 0n;
    await editPassword('current-password').response;
    expect(mocks.invalidateUserSessions).not.toHaveBeenCalled();
  });
});
