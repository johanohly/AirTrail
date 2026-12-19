import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  current: {} as Record<string, unknown>,
  set: vi.fn(),
  envConfigured: null as { oauth: Record<string, boolean> } | null,
}));

vi.mock('#lib/server/authorization/authorize.ts', () => ({
  hasPermission: () => true,
}));
vi.mock('#lib/server/utils/config.ts', () => ({
  appConfig: {
    get: async () => ({ oauth: mocks.current }),
    set: mocks.set,
    get envConfigured() {
      return mocks.envConfigured;
    },
  },
}));

const { POST } = await import('./+server');

const save = async (
  fields: Record<string, string>,
  { isOwner = true }: { isOwner?: boolean } = {},
) => {
  const body = new FormData();
  for (const [key, value] of Object.entries({
    enabled: 'true',
    issuerUrl: 'https://idp.example',
    clientId: 'airtrail',
    clientSecret: '',
    ...fields,
  })) {
    body.set(key, value);
  }
  const response = await (POST as (event: object) => Promise<Response>)({
    locals: { authorization: { isOwner } },
    request: new Request('http://airtrail.example/api/oauth/save', {
      method: 'POST',
      body,
    }),
  });
  return (await response.json()) as { type: string };
};

beforeEach(() => {
  mocks.current = {
    enabled: true,
    issuerUrl: 'https://idp.example',
    clientId: 'airtrail',
    clientSecret: 'stored-secret',
  };
  mocks.set.mockReset().mockResolvedValue(true);
  mocks.envConfigured = null;
});

describe('saving the OAuth config', () => {
  it('keeps the stored secret when the provider is unchanged', async () => {
    expect((await save({})).type).toBe('success');
    expect(mocks.set.mock.calls[0]![0].oauth.clientSecret).toBeUndefined();
  });

  it('asks for the secret again when the issuer changes', async () => {
    const result = await save({ issuerUrl: 'https://other.example' });

    expect(result.type).toBe('failure');
    expect(JSON.stringify(result)).toContain(
      'Enter the client secret again after changing the issuer or client ID',
    );
    expect(mocks.set).not.toHaveBeenCalled();
  });

  it('asks for the secret again when the client ID changes', async () => {
    expect((await save({ clientId: 'other' })).type).toBe('failure');
    expect(mocks.set).not.toHaveBeenCalled();
  });

  it('changes the issuer when the secret comes from the environment', async () => {
    mocks.envConfigured = { oauth: { clientSecret: true } };

    const result = await save({ issuerUrl: 'https://other.example' });

    expect(result.type).toBe('success');
    expect(mocks.set.mock.calls[0]![0].oauth.issuerUrl).toBe(
      'https://other.example',
    );
  });

  it('saves a new issuer with a new secret', async () => {
    const result = await save({
      issuerUrl: 'https://other.example',
      clientSecret: 'new-secret',
    });

    expect(result.type).toBe('success');
    expect(mocks.set.mock.calls[0]![0].oauth).toMatchObject({
      issuerUrl: 'https://other.example',
      clientSecret: 'new-secret',
    });
  });

  it('lets an administrator save other settings', async () => {
    const result = await save(
      { buttonText: 'Company SSO' },
      { isOwner: false },
    );

    expect(result.type).toBe('success');
  });

  it('saves the secret when other fields come from the environment', async () => {
    mocks.current = {
      ...mocks.current,
      clientSecret: null,
      autoRegister: false,
      buttonText: 'Company SSO',
    };
    mocks.envConfigured = {
      oauth: {
        enabled: true,
        issuerUrl: true,
        clientId: true,
        autoRegister: true,
        buttonText: true,
      },
    };

    // The unchecked Auto Register switch is not posted, so the form fills in
    // its schema default.
    const result = await save(
      { clientSecret: 'new-secret' },
      { isOwner: false },
    );

    expect(result.type).toBe('success');
    expect(mocks.set.mock.calls[0]![0].oauth).toMatchObject({
      issuerUrl: 'https://idp.example',
      clientId: 'airtrail',
      clientSecret: 'new-secret',
      autoRegister: false,
      buttonText: 'Company SSO',
    });
  });

  it('keeps the environment value of a field it posts', async () => {
    mocks.envConfigured = { oauth: { issuerUrl: true, clientSecret: true } };

    const result = await save(
      { issuerUrl: 'https://other.example', clientSecret: 'posted' },
      { isOwner: false },
    );

    expect(result.type).toBe('success');
    const saved = mocks.set.mock.calls[0]![0].oauth;
    expect(saved.issuerUrl).toBe('https://idp.example');
    expect(saved.clientSecret).toBeUndefined();
    expect(JSON.stringify(result)).not.toContain('stored-secret');
  });

  it.each([
    ['issuer', { issuerUrl: 'https://other.example' }],
    ['client ID', { clientId: 'other' }],
  ])('only lets the owner change the %s', async (_, fields) => {
    const result = await save(
      { ...fields, clientSecret: 'new-secret' },
      { isOwner: false },
    );

    expect(result.type).toBe('failure');
    expect(JSON.stringify(result)).toContain(
      'Only the owner can change the issuer URL or client ID',
    );
    expect(mocks.set).not.toHaveBeenCalled();
  });
});
