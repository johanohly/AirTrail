import type { Page } from '@playwright/test';
import { airportsFactory } from '@test/factories/airports';
import { flightsFactory } from '@test/factories/flights';
import { usersFactory } from '@test/factories/users';
import { JFK, LHR } from '@test/fixtures/airports';
import { signIn } from '@test/helpers/auth';
import { expect, test } from '@test/index';
import { generateId } from 'lucia';

const FLIGHT_NUMBERS = ['BA100', 'BA200', 'BA300'];

const expectFlights = async (page: Page, visible: string[]) => {
  for (const flightNumber of FLIGHT_NUMBERS) {
    const row = page.getByText(flightNumber, { exact: true });
    await expect(row).toHaveCount(visible.includes(flightNumber) ? 1 : 0);
  }
};

// The stored scope has unit tests; this checks it in the browser, end to end.
test('an administrator keeps the chosen flight visibility after a reload', async ({
  page,
}) => {
  const { user: admin } = await usersFactory.create();
  const { user: other } = await usersFactory.create({
    displayName: `Other ${generateId(8)}`,
  });
  const { user: third } = await usersFactory.create();
  const { airport: origin } = await airportsFactory.getOrCreate(JFK);
  const { airport: destination } = await airportsFactory.getOrCreate(LHR);
  const flightIds: number[] = [];
  for (const [index, user] of [admin, other, third].entries()) {
    const { flight } = await flightsFactory.create({
      userId: user.id,
      flightNumber: FLIGHT_NUMBERS[index],
      date: '2024-03-01',
      fromId: origin.id,
      toId: destination.id,
    });
    flightIds.push(flight.id);
  }
  const viewOther = page.getByRole('button', {
    name: `View: ${other.displayName}`,
  });
  await signIn(page, admin);
  await page.goto('/flights');
  await expectFlights(page, ['BA100']);

  await page.getByRole('button', { name: 'View: Mine' }).click();
  const visibility = page
    .locator('[data-popover-content]')
    .filter({ hasText: 'Flight visibility' });
  await visibility.locator('label').filter({ hasText: 'User' }).click();
  // The only button there names the user whose flights are shown.
  await visibility.getByRole('button').click();
  await page.getByRole('option', { name: other.displayName }).click();
  await expectFlights(page, ['BA200']);

  await page.reload();
  await expect(viewOther).toBeVisible();
  await expectFlights(page, ['BA200']);

  // A link to the administrator's own flight still opens it, and the choice
  // is back on the next visit.
  await page.goto(`/?flight=${flightIds[0]}`);
  await expect(
    page.getByRole('button', { name: 'Open route details' }),
  ).toBeVisible();
  await expect(page.getByText('Showing flights for')).toHaveCount(0);
  await page.goto('/flights');
  await expect(viewOther).toBeVisible();

  // The choice belongs to the administrator who made it.
  await signIn(page, third);
  await page.reload();
  await expect(page.getByRole('button', { name: 'View: Mine' })).toBeVisible();
  await expectFlights(page, ['BA300']);
});
