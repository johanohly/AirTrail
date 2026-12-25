import type { Page } from '@playwright/test';
import { airportsFactory } from '@test/factories/airports';
import { flightsFactory } from '@test/factories/flights';
import { usersFactory } from '@test/factories/users';
import { CDG, JFK, LHR } from '@test/fixtures/airports';
import { signIn } from '@test/helpers/auth';
import { expect, test } from '@test/index';

const FLIGHTS = {
  BA100: { from: JFK, to: LHR, date: '2024-03-01' },
  AF200: { from: LHR, to: CDG, date: '2024-04-01' },
  AF300: { from: JFK, to: CDG, date: '2099-05-01' },
};

const expectFlights = async (page: Page, visible: string[]) => {
  for (const flightNumber of Object.keys(FLIGHTS)) {
    const row = page.getByText(flightNumber, { exact: true });
    await expect(row).toHaveCount(visible.includes(flightNumber) ? 1 : 0);
  }
};

// The model behind this has unit tests; this checks that the list follows it.
test('the list narrows to a time view and a filter, and remembers the view', async ({
  page,
}) => {
  const { user } = await usersFactory.create();
  for (const [flightNumber, { from, to, date }] of Object.entries(FLIGHTS)) {
    const { airport: origin } = await airportsFactory.getOrCreate(from);
    const { airport: destination } = await airportsFactory.getOrCreate(to);
    await flightsFactory.create({
      userId: user.id,
      flightNumber,
      date,
      fromId: origin.id,
      toId: destination.id,
    });
  }
  await signIn(page, user);
  await page.goto('/flights');
  await expectFlights(page, ['BA100', 'AF200', 'AF300']);

  await page.getByRole('button', { name: 'Filter', exact: true }).click();
  const menu = page.locator('[data-filter-menu-content]');
  await menu.getByRole('combobox').fill('france');
  await menu
    .getByRole('menuitemcheckbox', { name: 'Arrival country / France' })
    .click();
  await expectFlights(page, ['AF200', 'AF300']);
  await page.keyboard.press('Escape');

  const past = page.getByRole('dialog').getByRole('tab', { name: 'Past' });
  await past.click();
  await expectFlights(page, ['AF200']);

  await page.reload();
  await expect(past).toHaveAttribute('aria-selected', 'true');
  await expectFlights(page, ['BA100', 'AF200']);
});
