import type { Page } from '@playwright/test';
import { db } from '@test/db';
import type { User } from '@test/factories/users';
import { generateId } from 'lucia';

const SESSION_HOURS = 24;

/*
 * Starts a session without going through the login form. `access.spec.ts` and
 * `oauth.spec.ts` cover the form, so no other test has to pay for it.
 */
export const signIn = async (page: Page, user: User) => {
  const id = generateId(40);
  await db
    .insertInto('session')
    .values({
      id,
      userId: user.id,
      expiresAt: new Date(Date.now() + SESSION_HOURS * 3_600_000),
    })
    .execute();
  await page.context().addCookies([
    {
      name: 'auth_session',
      value: id,
      url: 'http://localhost:3000',
      httpOnly: true,
      sameSite: 'Lax',
    },
  ]);
};

/** Signs in and opens the map. Use `signIn` to start on another page. */
export const login = async (page: Page, user: User) => {
  await signIn(page, user);
  await page.goto('/');
};
