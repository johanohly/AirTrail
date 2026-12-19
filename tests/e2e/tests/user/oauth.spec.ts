import { stringify } from 'devalue';
import type { Page } from '@playwright/test';

import { usersFactory } from '@test/factories/users';
import { isPathname } from '@test/fixtures/url';
import { login } from '@test/helpers/auth';
import { db, expect, test } from '@test/index';

const fakeOidcProfileUrl = 'http://127.0.0.1:3001/__test/profile';

test.describe('OAuth', () => {
  const setFakeOidcProfile = async (profile: {
    sub: string;
    preferred_username: string;
    name?: string;
    groups?: string[];
    picture?: string;
  }) => {
    await fetch(fakeOidcProfileUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(profile),
    });
  };

  // Auto-login is a server-wide setting and other workers sign in through the
  // password form, so turn it on for this page's login data only. The data is
  // devalue-encoded: each field holds an index into `data`.
  const enableAutoLogin = async (page: Page) => {
    await page.route('**/login/__data.json*', async (route) => {
      const response = await route.fetch();
      const body = (await response.json()) as {
        nodes: ({ type: string; data: unknown[] } | null)[];
      };
      for (const node of body.nodes) {
        if (node?.type !== 'data') continue;
        for (const value of node.data) {
          if (value && typeof value === 'object' && 'autoLogin' in value) {
            (value as { autoLogin: number }).autoLogin =
              node.data.push(true) - 1;
          }
        }
      }
      await route.fulfill({ response, json: body });
    });
  };

  test('requires local password verification before linking an existing account', async ({
    page,
  }) => {
    const { user } = await usersFactory.create({ password: 'testPassword123' });
    const oauthSub = `oauth-sub-${user.id}`;

    await setFakeOidcProfile({
      sub: oauthSub,
      preferred_username: user.username,
      name: user.displayName,
    });

    await page.goto('/login');
    const authorizeRequestPromise = page.waitForRequest((request) =>
      request.url().startsWith('http://127.0.0.1:3001/auth?'),
    );
    await page.getByRole('button', { name: 'Log in with SSO' }).click();
    const authorizeUrl = new URL((await authorizeRequestPromise).url());
    expect(authorizeUrl.searchParams.get('code_challenge')).toBeTruthy();
    expect(authorizeUrl.searchParams.get('code_challenge_method')).toBe('S256');
    if (process.env.OAUTH_PROMPT) {
      expect(authorizeUrl.searchParams.get('prompt')).toBe(
        process.env.OAUTH_PROMPT,
      );
    }

    await expect(
      page.getByText(
        'Log in with your AirTrail password to link this OAuth account.',
      ),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Log in with SSO' }),
    ).toBeHidden();
    await expect(page.locator('input[name="username"]')).toHaveValue(
      user.username,
    );

    let dbUser = await db
      .selectFrom('user')
      .select(['oauthId'])
      .where('id', '=', user.id)
      .executeTakeFirstOrThrow();
    expect(dbUser.oauthId).toBeNull();

    await page.fill('input[name="password"]', user.password);
    await page.click('button[type="submit"]');
    await page.waitForURL(isPathname('/'));

    dbUser = await db
      .selectFrom('user')
      .select(['oauthId'])
      .where('id', '=', user.id)
      .executeTakeFirstOrThrow();
    expect(dbUser.oauthId).toBe(oauthSub);
  });

  test('rejects an OAuth callback when the state does not match', async ({
    page,
  }) => {
    const username = `oauth_state_mismatch_${Date.now()}`;
    await setFakeOidcProfile({
      sub: `oauth-sub-${username}`,
      preferred_username: username,
      name: 'OAuth State Mismatch',
    });

    await page.route('**/api/oauth/callback', async (route) => {
      const body = JSON.parse(route.request().postData() ?? '{}') as {
        url: string;
      };
      const callbackUrl = new URL(body.url);
      callbackUrl.searchParams.set('state', 'tampered-state');

      await route.continue({
        headers: {
          ...route.request().headers(),
          'content-type': 'application/json',
        },
        postData: JSON.stringify({ url: callbackUrl.toString() }),
      });
    });

    await page.goto('/login');
    const callbackResponsePromise = page.waitForResponse(
      (response) =>
        response.url().endsWith('/api/oauth/callback') &&
        response.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Log in with SSO' }).click();
    const callbackResponse = await callbackResponsePromise;

    expect(callbackResponse.status()).toBe(400);
    await expect(page.getByRole('heading', { name: 'Login' })).toBeVisible();

    const dbUser = await db
      .selectFrom('user')
      .select(['id'])
      .where('username', '=', username)
      .executeTakeFirst();
    expect(dbUser).toBeUndefined();
  });

  test('stays on the login form after logging out with auto-login on', async ({
    page,
  }) => {
    const username = `autologin_${Date.now().toString(36)}`;
    await setFakeOidcProfile({
      sub: `oauth-sub-${username}`,
      preferred_username: username,
    });
    await enableAutoLogin(page);

    await page.goto('/login');
    await page.waitForURL(isPathname('/'));

    await page.locator('id=settings-button').click();
    await page.getByRole('button', { name: 'Log out' }).click();
    await page.waitForURL('/login?autoLogin=false');

    const providerRequests: string[] = [];
    page.on('request', (request) => {
      if (request.url().startsWith('http://127.0.0.1:3001/auth?')) {
        providerRequests.push(request.url());
      }
    });
    await expect(page.getByRole('heading', { name: 'Login' })).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(providerRequests).toEqual([]);
    await expect(page).toHaveURL('/login?autoLogin=false');

    await page.getByRole('button', { name: 'Log in with SSO' }).click();
    await page.waitForURL(isPathname('/'));
  });

  test('shows the login form and the error when an auto-login callback fails', async ({
    page,
  }) => {
    await setFakeOidcProfile({
      sub: `oauth-sub-toolong-${Date.now()}`,
      preferred_username: `too_long_${Date.now().toString(36)}_username`,
    });
    await enableAutoLogin(page);

    const providerRequests: string[] = [];
    page.on('request', (request) => {
      if (request.url().startsWith('http://127.0.0.1:3001/auth?')) {
        providerRequests.push(request.url());
      }
    });

    await page.goto('/login');
    await expect(
      page.getByText('Username must be at most 20 characters long'),
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Login' })).toBeVisible();
    await expect(page).toHaveURL('/login?autoLogin=false');
    await page.waitForLoadState('networkidle');
    expect(providerRequests).toHaveLength(1);

    await page.reload();
    await expect(page.getByRole('heading', { name: 'Login' })).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(providerRequests).toHaveLength(1);
  });

  test('shows the login form when auto-login cannot reach the provider', async ({
    page,
  }) => {
    await enableAutoLogin(page);
    await page.route('**/api/trpc/oauth.authorize*', (route) => route.abort());

    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Login' })).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Log in with SSO' }),
    ).toBeEnabled();
  });

  test('assigns roles from the environment and locks the role assignment settings', async ({
    page,
  }) => {
    const username = `envrole_${Date.now().toString(36)}`;
    await setFakeOidcProfile({
      sub: `oauth-sub-${username}`,
      preferred_username: username,
      groups: ['staff', 'airtrail-e2e-admins'],
    });

    await page.goto('/login');
    await page.getByRole('button', { name: 'Log in with SSO' }).click();
    await page.waitForURL(isPathname('/'));

    const dbUser = await db
      .selectFrom('user')
      .select(['roleId', 'roleAssignmentSource'])
      .where('username', '=', username)
      .executeTakeFirstOrThrow();
    expect(dbUser).toEqual({
      roleId: 'role-administrator',
      roleAssignmentSource: 'oauth',
    });

    await page.context().clearCookies();
    const { user } = await usersFactory.create();
    await login(page, user);
    await page.locator('id=settings-button').click();
    await page.getByRole('button', { name: 'OAuth', exact: true }).click();
    await page.getByRole('tab', { name: 'Role assignment' }).click();

    await expect(
      page.getByText(
        'When UserInfo claim /groups contains "airtrail-e2e-admins", assign Administrator.',
      ),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Save role assignment' }),
    ).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Add rule' })).toHaveCSS(
      'pointer-events',
      'none',
    );

    await page.getByText('Test with sample claims').click();
    await page
      .getByLabel('UserInfo claims')
      .fill(JSON.stringify({ groups: ['airtrail-e2e-admins'] }));
    await page.getByRole('button', { name: 'Test rules' }).click();
    await expect(
      page.getByText('Administrator would be assigned'),
    ).toBeVisible();

    const update = await page.request.post(
      '/api/trpc/role.updateOAuthMappings?batch=1',
      { data: { 0: stringify({ mode: 'off', mappings: [] }) } },
    );
    expect(update.status()).toBe(403);
    expect(await update.text()).toContain(
      'Role assignment is set by environment variables',
    );
  });

  test('copies the provider picture at login and locks uploads', async ({
    page,
  }) => {
    const username = `picture_${Date.now().toString(36)}`;
    await setFakeOidcProfile({
      sub: `oauth-sub-${username}`,
      preferred_username: username,
      picture: 'http://127.0.0.1:3001/__test/picture-redirect',
    });

    await page.goto('/login');
    await page.getByRole('button', { name: 'Log in with SSO' }).click();
    await page.waitForURL(isPathname('/'));

    await expect
      .poll(async () => {
        const user = await db
          .selectFrom('user')
          .select('avatarSource')
          .where('username', '=', username)
          .executeTakeFirst();
        return user?.avatarSource;
      })
      .toBe('oauth');

    await page.reload();
    await page.locator('id=settings-button').click();
    const dialog = page.getByRole('dialog').filter({ hasText: 'Settings' });
    await dialog.getByRole('button', { name: 'General', exact: true }).click();
    await expect(
      dialog.getByRole('img', {
        name: 'Picture managed by your identity provider',
      }),
    ).toHaveJSProperty('tagName', 'IMG');
    await expect(
      dialog.getByRole('button', { name: /profile picture/ }),
    ).toHaveCount(0);
  });

  test('keeps Auto Register off after saving the connection', async ({
    page,
  }) => {
    const savedAutoRegister = async () => {
      const { config } = await db
        .selectFrom('appConfig')
        .select('config')
        .executeTakeFirstOrThrow();
      return (config as { oauth: { autoRegister: boolean } }).oauth
        .autoRegister;
    };
    const saveConnection = async () => {
      const saved = page.waitForResponse(
        (response) =>
          response.url().endsWith('/api/oauth/save') && response.ok(),
      );
      await page.getByRole('button', { name: 'Save connection' }).click();
      await saved;
      await expect(
        page.getByText('Connection settings are saved'),
      ).toBeVisible();
    };

    const { user } = await usersFactory.create();
    await login(page, user);
    await page.locator('id=settings-button').click();
    await page.getByRole('button', { name: 'OAuth', exact: true }).click();

    const autoRegister = page.getByRole('switch', { name: 'Auto Register' });
    await expect(autoRegister).toBeChecked();
    await autoRegister.click();
    await saveConnection();
    expect(await savedAutoRegister()).toBe(false);

    // Other tests in this file sign up through the provider.
    await autoRegister.click();
    await saveConnection();
    expect(await savedAutoRegister()).toBe(true);
  });
});
