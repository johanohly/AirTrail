import type { Page } from '@playwright/test';
import { airportsFactory } from '@test/factories/airports';
import { flightsFactory } from '@test/factories/flights';
import { usersFactory } from '@test/factories/users';
import { JFK, LHR } from '@test/fixtures/airports';
import { signIn } from '@test/helpers/auth';
import { expect, test } from '@test/index';
import { generateId } from 'lucia';

const expectFlights = async (
  page: Page,
  { shown, hidden }: { shown: string; hidden: string },
) => {
  await expect(page.getByText(shown, { exact: true })).toHaveCount(1);
  await expect(page.getByText(hidden, { exact: true })).toHaveCount(0);
};

// The stored scope has unit tests; this checks that a reload asks for it.
test('an administrator keeps the chosen flight visibility after a reload', async ({
  page,
}) => {
  const { user: admin } = await usersFactory.create();
  const { user: other } = await usersFactory.create({
    displayName: `Other ${generateId(8)}`,
  });
  const { airport: origin } = await airportsFactory.getOrCreate(JFK);
  const { airport: destination } = await airportsFactory.getOrCreate(LHR);
  for (const [userId, flightNumber] of [
    [admin.id, 'BA100'],
    [other.id, 'BA200'],
  ] as const) {
    await flightsFactory.create({
      userId,
      flightNumber,
      date: '2024-03-01',
      fromId: origin.id,
      toId: destination.id,
    });
  }
  await signIn(page, admin);
  await page.goto('/flights');
  await expectFlights(page, { shown: 'BA100', hidden: 'BA200' });

  await page.getByRole('button', { name: 'View: Mine' }).click();
  const visibility = page
    .locator('[data-popover-content]')
    .filter({ hasText: 'Flight visibility' });
  await visibility.locator('label').filter({ hasText: 'User' }).click();
  // The only button there names the user whose flights are shown.
  await visibility.getByRole('button').click();
  await page.getByRole('option', { name: other.displayName }).click();
  await expectFlights(page, { shown: 'BA200', hidden: 'BA100' });

  await page.reload();
  await expect(
    page.getByRole('button', { name: `View: ${other.displayName}` }),
  ).toBeVisible();
  await expectFlights(page, { shown: 'BA200', hidden: 'BA100' });

  // The choice belongs to the administrator who made it.
  await signIn(page, other);
  await page.reload();
  await expect(page.getByRole('button', { name: 'View: Mine' })).toBeVisible();
  await expectFlights(page, { shown: 'BA200', hidden: 'BA100' });
});
