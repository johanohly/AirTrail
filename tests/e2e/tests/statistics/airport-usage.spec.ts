import type { Page } from '@playwright/test';
import { db } from '@test/db';
import { airportsFactory } from '@test/factories/airports';
import { flightsFactory } from '@test/factories/flights';
import { usersFactory } from '@test/factories/users';
import { JFK, LHR } from '@test/fixtures/airports';
import { login } from '@test/helpers/auth';
import { expect, test } from '@test/index';

const createFlights = async () => {
  const { user } = await usersFactory.create();
  const { airport: jfk } = await airportsFactory.getOrCreate(JFK);
  const { airport: lhr } = await airportsFactory.getOrCreate(LHR);
  for (const [i, runway] of ['9L', 'RWY 09L', '27R'].entries()) {
    await flightsFactory.create({
      userId: user.id,
      date: `2024-0${i + 1}-15`,
      fromId: lhr.id,
      toId: jfk.id,
      departureRunway: runway,
      departureTerminal: '5',
      departureGate: 'B36',
    });
  }
  await flightsFactory.create({
    userId: user.id,
    date: '2024-06-15',
    fromId: jfk.id,
    toId: lhr.id,
    arrivalRunway: '27R',
    arrivalTerminal: 'T3',
  });
  return user;
};

const airportSheet = (page: Page) =>
  page
    .getByTestId('statistics-drill-down')
    .filter({ has: page.getByRole('region', { name: 'Runways' }) });

const airportRow = (page: Page, scope = 'statistics-scroll') =>
  page
    .getByTestId(scope)
    .getByRole('button', { name: /^GB LHR/ })
    .first();

test("ranks an airport's runways, terminals and gates", async ({ page }) => {
  await login(page, await createFlights());
  await page.getByTestId('statistics-button').click();
  await airportRow(page).click();

  const sheet = airportSheet(page);
  const runways = sheet
    .getByRole('region', { name: 'Runways' })
    .getByRole('button');
  await expect(runways).toHaveText([/09L\s*2/, /27R\s*2/]);
  await expect(
    sheet.getByRole('region', { name: 'Terminals' }).getByRole('button'),
  ).toHaveText([/5\s*3/, /3\s*1/]);
  await expect(
    sheet.getByRole('region', { name: 'Gates' }).getByRole('button'),
  ).toHaveText([/B36\s*Terminal 5\s*3/, /Not recorded\s*1/]);

  await sheet.getByRole('tab', { name: /Departures/ }).click();
  await expect(runways).toHaveText([/09L\s*2/, /27R\s*1/]);
  await sheet.getByRole('tab', { name: /Arrivals/ }).click();
  await expect(runways).toHaveText([/27R\s*1/]);

  await runways.first().click();
  await expect(
    sheet
      .getByRole('region', { name: 'Runways' })
      .getByRole('button', { name: /JFK.*LHR/ }),
  ).toHaveCount(1);
});

test("shows an airport's destinations, times and records", async ({ page }) => {
  const { user } = await usersFactory.create();
  const { airport: jfk } = await airportsFactory.getOrCreate(JFK);
  const { airport: lhr } = await airportsFactory.getOrCreate(LHR);
  await flightsFactory.create({
    userId: user.id,
    date: '2024-03-15',
    fromId: lhr.id,
    toId: jfk.id,
    departureScheduled: '2024-03-15T10:00:00.000Z',
    departure: '2024-03-15T10:30:00.000Z',
    takeoffActual: '2024-03-15T10:48:00.000Z',
    arrival: '2024-03-15T18:00:00.000Z',
    departureRunway: '27R',
  });
  await login(page, user);
  await page.getByTestId('statistics-button').click();
  await airportRow(page).click();

  const sheet = airportSheet(page);
  await expect(sheet.getByText('18m gate to takeoff')).toBeVisible();
  await expect(sheet.getByRole('img', { name: /27R, 1/ })).toBeVisible();
  await expect(
    sheet
      .getByRole('region', { name: 'Destinations and origins' })
      .getByRole('button'),
  ).toHaveText([/JFK.*1/]);
  await expect(
    sheet.getByRole('region', { name: 'Records' }).getByRole('button').first(),
  ).toHaveText(/Longest route\s*LHR – JFK/);

  const late = sheet.getByRole('button', { name: /Late departures/ });
  await expect(late).toHaveText(/1 of 1 · 100%/);
  await late.click();
  await expect(sheet.getByText('+30m')).toBeVisible();

  await sheet.getByRole('tab', { name: /Arrivals/ }).click();
  await expect(sheet.getByRole('region', { name: 'Origins' })).toBeVisible();
  await expect(late).toHaveCount(0);
});

test('keeps the scroll position when showing more', async ({ page }) => {
  const { user } = await usersFactory.create();
  const { airport: jfk } = await airportsFactory.getOrCreate(JFK);
  const { airport: lhr } = await airportsFactory.getOrCreate(LHR);
  for (let i = 1; i <= 7; i++) {
    await flightsFactory.create({
      userId: user.id,
      date: `2024-03-0${i}`,
      fromId: lhr.id,
      toId: jfk.id,
      departureGate: `A${i}`,
    });
  }
  await login(page, user);
  await page.setViewportSize({ width: 1100, height: 500 });
  await page.getByTestId('statistics-button').click();
  await airportRow(page).click();

  const sheet = airportSheet(page);
  for (const [name, firstNewRow] of [
    ['Show 4 more gates', /A4/],
    ['Show 2 more flights', /LHR.*JFK/],
  ] as const) {
    const button = sheet.getByRole('button', { name });
    await button.scrollIntoViewIfNeeded();
    const before = await button.boundingBox();
    await button.click();
    await expect(button).toHaveCount(0);

    // The first new row takes the button's place, and the focus.
    const focused = page.locator(':focus');
    await expect(focused).toHaveText(firstNewRow);
    const after = await focused.boundingBox();
    expect(Math.abs(after!.y - before!.y)).toBeLessThan(10);
  }
});

test('returns to the airport list it was opened from', async ({ page }) => {
  await login(page, await createFlights());
  await page.getByTestId('statistics-button').click();
  await page.getByRole('button', { name: 'All 2 airports' }).click();
  const row = airportRow(page, 'statistics-drill-down');
  await row.click();

  const sheet = airportSheet(page);
  await expect(sheet).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await expect(row).toBeFocused();

  await page.goForward();
  await expect(sheet).toBeVisible();
  await page.goBack();
  await expect(sheet).toHaveCount(0);
  await page.goBack();
  await expect(page.getByTestId('statistics-drill-down')).toHaveCount(0);
  await expect(page.getByTestId('statistics-scroll')).toBeVisible();
});

test('fits a phone', async ({ page }) => {
  await login(page, await createFlights());
  await page.getByTestId('statistics-button').click();
  await page.setViewportSize({ width: 360, height: 740 });
  await airportRow(page).click();

  const sheet = airportSheet(page);
  await expect(sheet).toBeVisible();
  expect(await sheet.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
});

test('stays hidden on public shares', async ({ page }) => {
  const user = await createFlights();
  const slug = `e2e-${crypto.randomUUID()}`;
  await db
    .insertInto('publicShare')
    .values({ userId: user.id, slug, showStats: true })
    .execute();
  await page.goto(`/share/${slug}`);
  await page.getByRole('button', { name: 'Statistics' }).click();
  await airportRow(page).click();

  await expect(page.getByTestId('statistics-drill-down')).toBeVisible();
  await expect(airportSheet(page)).toHaveCount(0);
});
