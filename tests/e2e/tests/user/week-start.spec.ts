import { airportsFactory } from '@test/factories/airports';
import { flightsFactory } from '@test/factories/flights';
import { preferencesFactory } from '@test/factories/preferences';
import { usersFactory } from '@test/factories/users';
import { JFK, LHR } from '@test/fixtures/airports';
import { login } from '@test/helpers/auth';
import { expect, test } from '@test/index';

// en-US weeks start on Sunday, de-DE weeks on Monday.
for (const [locale, weekStartsOn, first, chartFirst] of [
  ['en-US', 'mon', 'Mo', 'Mon'],
  ['en-US', 'auto', 'Su', 'Sun'],
  ['de-DE', 'auto', 'Mo', 'Mon'],
] as const) {
  test(`calendars and charts start the week on ${chartFirst} for "${weekStartsOn}" in ${locale}`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ locale });
    const page = await context.newPage();
    const { user } = await usersFactory.create();
    await preferencesFactory.set(user.id, { weekStartsOn });
    const { airport: from } = await airportsFactory.getOrCreate(JFK);
    const { airport: to } = await airportsFactory.getOrCreate(LHR);
    await flightsFactory.create({
      userId: user.id,
      date: '2024-01-01',
      fromId: from.id,
      toId: to.id,
    });
    await login(page, user);
    const firstHeadCell = page.locator('th').first();

    await page.getByTestId('add-flight-button').click();
    await page
      .getByTestId('datetime-departure')
      .locator('button[name="departure"]')
      .click();
    await expect(firstHeadCell).toHaveText(first);

    await page.goto('/flights');
    await page.getByRole('button', { name: 'Filter', exact: true }).click();
    await page.getByRole('option', { name: 'Date', exact: true }).hover();
    await expect(firstHeadCell).toHaveText(first);

    await page.goto('/statistics');
    const chart = page.getByTestId('flights-per-weekday');
    await chart.scrollIntoViewIfNeeded();
    await chart.locator('.lc-tooltip-rect').first().hover();
    await expect(page.locator('.lc-tooltip-root')).toContainText(chartFirst);
    await context.close();
  });
}
