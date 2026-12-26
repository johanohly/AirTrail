## What Belongs Here

A test belongs here when a failure would really hurt and only a browser against
a real server can show it: signing in and access control, creating, editing and
deleting flights, imports, public shares, data loss and time zones.

Everything else is a unit test next to the code, which runs in milliseconds.
That goes for calculations, parsing and filtering, and also for a small bug
that is unlikely to come back. Layout and animation details need no test.

Before adding a test, check whether an existing one already walks the same path
and can assert one more thing.

## How It Works

- `setup/` runs first, on its own, because it empties the user table.
- `tests/` runs in parallel, also within a file. Each test creates its own user
  and flights with the factories and needs no cleanup. Airports, custom fields
  and the server's settings are shared, so don't change them.
- `playwright.config.ts` starts the built app and a fake OpenID provider. The
  browser can reach nothing else, and the map has an empty style.

## Writing Tests

```typescript
import { usersFactory } from '@test/factories/users';
import { signIn } from '@test/helpers/auth';
import { expect, test } from '@test/index';

test('a new user has no flights', async ({ page }) => {
  const { user } = await usersFactory.create();
  await signIn(page, user);

  await page.goto('/flights');
  await expect(page.getByText('No flights yet')).toBeVisible();
});
```

`signIn` starts a session without opening a page. `login` also opens the map.

## Running Tests

The tests use the database in `.env` and **delete every user in it**. Point
`DB_URL` at a database you can lose, with the migrations applied.

```bash
bun run build
bun run test:e2e
```

A server that already runs on port 3000 is used instead of the build. Start it
with the variables from `playwright.config.ts`, or signing in runs into the rate
limits and the OAuth tests fail.

In CI a failed test runs once more to record a trace, and the run fails even if
that second attempt passes.
