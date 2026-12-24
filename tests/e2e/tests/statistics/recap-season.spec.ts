import type { Page } from '@playwright/test';
import { airportsFactory } from '@test/factories/airports';
import { flightsFactory } from '@test/factories/flights';
import { usersFactory } from '@test/factories/users';
import { CDG, JFK, LHR } from '@test/fixtures/airports';
import { login } from '@test/helpers/auth';
import {
  openAddFlightModal,
  pickAirport,
  setDateTime,
  submitFlightForm,
} from '@test/helpers/flight-form';
import { db, expect, test } from '@test/index';

const account = async () => {
  const { user } = await usersFactory.create();
  const { airport: from } = await airportsFactory.getOrCreate(JFK);
  const { airport: to } = await airportsFactory.getOrCreate(LHR);
  const { airport: other } = await airportsFactory.getOrCreate(CDG);
  const add = (date: string) =>
    flightsFactory.create({
      userId: user.id,
      date,
      fromId: from.id,
      toId: to.id,
    });
  const record = () =>
    db
      .selectFrom('userRecap')
      .selectAll()
      .where('userId', '=', user.id)
      .executeTakeFirst();
  return { user, from, to, other, add, record };
};
const date = (page: Page, day: string) =>
  page.clock.setFixedTime(new Date(day + 'T12:00:00Z'));
const moment = (page: Page) => page.locator('[data-stamp-moment]');
const passport = (page: Page) => page.locator('[data-map-passport]');

test('records the first visit quietly and shows the passport only within the season', async ({
  page,
}) => {
  const { user, from, to, add, record } = await account();
  await add('2026-03-07');
  await date(page, '2026-12-14');
  await login(page, user);
  await expect
    .poll(async () => (await record())?.airportIds)
    .toEqual([from.id, to.id]);
  await expect(moment(page)).toHaveCount(0);
  await expect(passport(page)).toHaveCount(0);
  for (const day of ['2026-12-15', '2026-12-31', '2027-01-01', '2027-01-31']) {
    await date(page, day);
    await page.reload();
    await expect(passport(page)).toContainText(
      day.startsWith('2026') ? '2026 so far' : 'Your 2026',
    );
    await expect(moment(page)).toHaveCount(0);
  }
  await date(page, '2027-02-01');
  await page.reload();
  await expect(page.getByTestId('statistics-button')).toBeVisible();
  await expect(passport(page)).toHaveCount(0);
});

test('keeps a December dismissal on a second device until the next season', async ({
  page,
  browser,
}) => {
  const { user, add, record } = await account();
  await add('2026-05-01');
  await add('2027-05-01');
  await date(page, '2026-12-22');
  await login(page, user);
  await page.getByRole('button', { name: 'Hide until next year' }).focus();
  await expect(
    page.getByRole('button', { name: 'Hide until next year' }),
  ).toBeFocused();
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await record())?.dismissedYear).toBe(2026);
  await expect(passport(page)).toHaveCount(0);
  const phone = await browser.newPage({
    baseURL: new URL(page.url()).origin,
    viewport: { width: 360, height: 800 },
  });
  try {
    await date(phone, '2027-01-08');
    await login(phone, user);
    await expect(phone.getByTestId('statistics-button')).toBeVisible();
    await expect(passport(phone)).toHaveCount(0);
    await date(phone, '2027-12-15');
    await phone.reload();
    await expect(passport(phone)).toContainText('2027 so far');
    await phone.getByTestId('statistics-button').click();
    await expect(passport(phone)).toBeHidden();
    await phone.keyboard.press('Escape');
    await passport(phone).getByRole('link').click();
    await expect(phone).toHaveURL(/recap\?year=2027$/);
    await expect(
      phone.getByRole('button', { name: 'Open your 2027 passport' }),
    ).toBeVisible();
  } finally {
    await phone.close();
  }
});

for (const count of [1, 2]) {
  test(`replaces the save message with ${count} new airport stamp(s) and opens the right book`, async ({
    page,
  }) => {
    const { user, from, to, other, record, add } = await account();
    if (count === 1) await add('2022-01-01');
    await page.emulateMedia({
      reducedMotion: count === 1 ? 'reduce' : 'no-preference',
    });
    await login(page, user);
    await expect.poll(record).toBeTruthy();
    const modal = await openAddFlightModal(page);
    await pickAirport(page, modal, 'From', from);
    await pickAirport(page, modal, 'To', count === 1 ? other : to);
    await setDateTime(modal, 'departure', { date: '2024-06-02' });
    await submitFlightForm(page, modal);
    await expect(moment(page)).toContainText(
      count === 1 ? 'Stamp 2:' : 'Stamps 1 and 2:',
    );
    await expect(moment(page).locator('.ink')).toHaveCount(count);
    await expect(moment(page).locator('.hand')).toHaveCount(
      count === 1 ? 0 : 2,
    );
    await expect(page.getByText(/flight added/i)).toHaveCount(0);
    const link = moment(page).getByRole('link');
    await link.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/recap\?year=2024&book=stamps/);
    await expect(
      page.getByRole('button', { name: /JFK, .*Show flights/ }),
    ).toBeVisible();
  });
}

test('claims flights added elsewhere only once after they land', async ({
  page,
  context,
}) => {
  const { user, record, add } = await account();
  await add('2026-12-22');
  await date(page, '2026-12-21');
  await login(page, user);
  await expect.poll(async () => (await record())?.airportIds).toEqual([]);
  await expect(passport(page)).toHaveCount(0);
  const second = await context.newPage();
  await date(page, '2026-12-23');
  await Promise.all([page.reload(), second.goto('/')]);
  await expect(passport(page)).toBeVisible();
  await expect(passport(second)).toBeVisible();
  await expect.poll(async () => (await record())?.airportIds.length).toBe(2);
  await expect
    .poll(
      async () => (await moment(page).count()) + (await moment(second).count()),
    )
    .toBe(1);
  await second.close();
});

test('summarises an import across years and opens the latest passport', async ({
  page,
}) => {
  const { user, record } = await account();
  await login(page, user);
  await expect.poll(record).toBeTruthy();
  await page.locator('#settings-button').first().click();
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await page.locator('label[for="airtrail"]').click();
  await page.getByRole('button', { name: 'Next' }).click();
  const flights = [JFK, CDG].map((airport, i) => ({
    date: `202${i}-06-15`,
    from: { code: airport.icao },
    to: { code: LHR.icao },
    departure: null,
    arrival: null,
    duration: null,
    airline: null,
    aircraft: null,
    flightNumber: null,
    aircraftReg: null,
    note: null,
    passengers: [
      {
        userId: user.id,
        guestName: null,
        seat: null,
        seatNumber: null,
        seatClass: null,
        flightReason: null,
      },
    ],
  }));
  await page.locator('#file').setInputFiles({
    name: 'airtrail.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({
        users: [
          {
            id: user.id,
            username: user.username,
            displayName: user.displayName,
          },
        ],
        flights,
      }),
    ),
  });
  await page.getByRole('button', { name: 'Next' }).click();
  await page
    .getByRole('button', { name: 'Import', exact: true })
    .last()
    .click();
  await page.getByRole('button', { name: 'Continue Import' }).click();
  await expect(page.getByText('Successfully imported 2 flights')).toBeVisible();
  await expect(moment(page)).toContainText('3 new stamps');
  await moment(page).getByRole('link').click();
  await expect(page).toHaveURL(/recap\?year=2021&book=stamps/);
  await expect(
    page.getByRole('button', { name: /CDG, .*Show flights/ }),
  ).toBeVisible();
});

test('keeps the save and retries a failed stamp request on a later visit', async ({
  page,
}) => {
  const { user, from, to, record } = await account();
  await login(page, user);
  await expect.poll(record).toBeTruthy();
  await page.route('**/api/trpc/recap.record**', (route) => route.abort());
  const modal = await openAddFlightModal(page);
  await pickAirport(page, modal, 'From', from);
  await pickAirport(page, modal, 'To', to);
  await setDateTime(modal, 'departure', { date: '2024-06-02' });
  await submitFlightForm(page, modal);
  await expect(page.getByText(/flight added/i)).toBeVisible();
  expect((await record())?.airportIds).toEqual([]);
  await page.unroute('**/api/trpc/recap.record**');
  await page.reload();
  await expect(moment(page)).toContainText('Stamps 1 and 2');
  await openAddFlightModal(page);
  await expect(moment(page)).toHaveCount(0);
  expect((await record())?.airportIds).toEqual([from.id, to.id]);
});
