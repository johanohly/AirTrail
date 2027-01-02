import { airportsFactory } from '@test/factories/airports';
import { flightsFactory } from '@test/factories/flights';
import { usersFactory } from '@test/factories/users';
import { CDG, JFK, LHR } from '@test/fixtures/airports';
import { signIn } from '@test/helpers/auth';
import { expect, test } from '@test/index';

// The numbers themselves have unit tests in `src/lib/stats`.
test('statistics follow the selected year and list the flights behind a number', async ({
  page,
}) => {
  const { user } = await usersFactory.create();
  const { airport: jfk } = await airportsFactory.getOrCreate(JFK);
  const { airport: lhr } = await airportsFactory.getOrCreate(LHR);
  const { airport: cdg } = await airportsFactory.getOrCreate(CDG);
  for (const [date, from, to, departureRunway] of [
    ['2024-06-15', jfk, lhr],
    ['2025-06-15', lhr, cdg, '9L'],
    ['2025-06-16', cdg, lhr],
    ['2025-06-17', lhr, cdg, 'RWY 09L'],
  ] as const) {
    await flightsFactory.create({
      userId: user.id,
      date,
      fromId: from.id,
      toId: to.id,
      departureRunway,
    });
  }
  await signIn(page, user);
  await page.goto('/statistics');

  const total = page
    .getByRole('dialog')
    .getByText('Flights', { exact: true })
    .locator('..');
  await expect(total).toMatchAriaSnapshot('- text: /Flights 4 since/');
  const bars = page.getByTestId('flights-per-year').locator('.lc-tooltip-rect');
  await bars.nth(1).click();
  await expect(
    page.getByRole('button', { name: '2025: 3 flights' }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(total).toMatchAriaSnapshot('- text: /Flights 3/');

  await page.getByRole('button', { name: /CDG – LHR/ }).click();
  const sheet = page.getByTestId('statistics-drill-down');
  const routes = sheet.getByRole('button', { name: /–/ });
  await expect(routes).toHaveCount(1);
  await expect(routes).toContainText('CDG – LHR');
  await expect(routes).toContainText('3');

  await sheet.getByRole('button', { name: 'Back to statistics' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(total).toBeVisible();

  await page.getByRole('button', { name: 'All 2 airports' }).click();
  await sheet.getByRole('button', { name: /LHR/ }).click();
  const runways = page.getByRole('region', { name: 'Runways' });
  await runways.getByRole('button', { name: /^09L 2$/ }).click();
  await expect(runways.getByRole('button', { name: /LHR.*CDG/ })).toHaveCount(
    2,
  );
  await page.goBack();
  await expect(runways).toHaveCount(0);
  await expect(sheet.getByRole('heading', { name: 'Airports' })).toBeVisible();
});
