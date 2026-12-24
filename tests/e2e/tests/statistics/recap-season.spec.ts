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

for (const [before, after, first, next] of [
  ['2026-12-14', '2026-12-15', null, '2026 so far'],
  ['2026-12-31', '2027-01-01', '2026 so far', 'Your 2026'],
  ['2027-01-31', '2027-02-01', 'Your 2026', null],
] as const) {
  test(`records the first visit quietly and updates the passport from ${before} to ${after}`, async ({
    page,
  }) => {
    const { user, from, to, add, record } = await account();
    await add('2026-03-07');
    await date(page, before);
    await login(page, user);
    await expect
      .poll(async () => (await record())?.airportIds)
      .toEqual([from.id, to.id]);
    const check = async (label: string | null) => {
      if (label) await expect(passport(page)).toContainText(label);
      else await expect(passport(page)).toHaveCount(0);
      await expect(moment(page)).toHaveCount(0);
    };
    await check(first);
    await date(page, after);
    await page.evaluate(() =>
      document.dispatchEvent(new Event('visibilitychange')),
    );
    await check(next);
    await page.reload();
    await expect(page.getByTestId('statistics-button')).toBeVisible();
    await check(next);
  });
}

test('keeps a December dismissal on a second device until the next season', async ({
  page,
  browser,
}) => {
  const { user, add, record } = await account();
  await add('2026-05-01');
  await add('2027-05-01');
  await date(page, '2026-12-22');
  await login(page, user);
  const phone = await browser.newPage({
    baseURL: new URL(page.url()).origin,
    viewport: { width: 360, height: 800 },
  });
  try {
    await date(phone, '2027-01-08');
    await login(phone, user);
    await expect(passport(phone)).toContainText('Your 2026');
    await page.getByRole('button', { name: 'Hide until next year' }).focus();
    await expect(
      page.getByRole('button', { name: 'Hide until next year' }),
    ).toBeFocused();
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await record())?.dismissedYear).toBe(2026);
    await expect(passport(page)).toHaveCount(0);

    await phone.evaluate(() =>
      document.dispatchEvent(new Event('visibilitychange')),
    );
    await expect(passport(phone)).toHaveCount(0);
    await phone.reload();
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
    await expect(
      page.getByRole('status').filter({ hasText: 'In your 2024 passport' }),
    ).toHaveCount(1);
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
  browserName,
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
  if (browserName === 'webkit') {
    const link = page
      .getByRole('dialog')
      .getByRole('link', { name: /3 new stamps/ });
    await link.focus();
    await expect(link).toBeFocused();
    await page.keyboard.press('Enter');
  } else {
    await moment(page).getByRole('link').click();
  }
  await expect(page).toHaveURL(/recap\?year=2021&book=stamps/);
  await expect(
    page.getByRole('button', { name: /CDG, .*Show flights/ }),
  ).toBeVisible();
});

const save = async (
  page: Page,
  { from, to }: Awaited<ReturnType<typeof account>>,
  day = '2024-06-02',
) => {
  const modal = await openAddFlightModal(page);
  await pickAirport(page, modal, 'From', from);
  await pickAirport(page, modal, 'To', to);
  await setDateTime(modal, 'departure', { date: day });
  await submitFlightForm(page, modal);
};

test.describe('unavailable or slow requests', () => {
  test.use({ serviceWorkers: 'block' });

  test('keeps the save and retries a failed stamp request on a later visit', async ({
    page,
  }) => {
    const data = await account();
    const { user, from, to, record } = data;
    await login(page, user);
    await expect.poll(record).toBeTruthy();
    let intercepted = 0;
    await page.route('**/api/trpc/recap.record**', (route) => {
      intercepted++;
      return route.abort();
    });
    await save(page, data);
    await expect(page.getByText(/flight added/i)).toBeVisible();
    await expect(moment(page)).toHaveCount(0);
    expect(intercepted).toBe(1);
    expect((await record())?.airportIds).toEqual([]);
    await page.unroute('**/api/trpc/recap.record**');
    await page.reload();
    await expect(moment(page)).toContainText('Stamps 1 and 2');
    await openAddFlightModal(page);
    await expect(moment(page)).toHaveCount(0);
    expect((await record())?.airportIds).toEqual([from.id, to.id]);
  });

  test('confirms the save and lets the next flight start before stamps or tracks respond', async ({
    page,
  }) => {
    const data = await account();
    const { user, record, from, to, other } = data;
    await login(page, user);
    await expect.poll(record).toBeTruthy();
    let requests = 0;
    const gate = Promise.withResolvers<void>();
    await page.route(
      /\/api\/trpc\/.*(recap\.record|flightTrack\.list)/,
      async (route) => {
        requests++;
        await gate.promise;
        await route.continue();
      },
    );
    try {
      await save(page, data);
      await expect(moment(page)).toContainText('Stamps 1 and 2');
      await expect.poll(() => requests).toBe(2);
      expect((await record())?.airportIds).toEqual([]);
      await openAddFlightModal(page);
      await expect(page.getByText(/flight added/i)).toBeVisible();
      await expect(moment(page)).toHaveCount(0);
      await expect(page.getByText(/flight added/i)).toHaveCount(0);
    } finally {
      gate.resolve();
    }
    const modal = page.getByRole('dialog').filter({ hasText: /new flight/i });
    await pickAirport(page, modal, 'From', to);
    await pickAirport(page, modal, 'To', other);
    await setDateTime(modal, 'departure', { date: '2024-06-03' });
    await submitFlightForm(page, modal);
    await expect(moment(page)).toContainText('Stamp 3:');
    await expect
      .poll(async () => (await record())?.airportIds)
      .toEqual([from.id, to.id, other.id]);
  });

  test('does not award committed airports again after a lost response', async ({
    page,
  }) => {
    const data = await account();
    const { user, record, from, to } = data;
    await login(page, user);
    await expect.poll(record).toBeTruthy();
    await page.route('**/api/trpc/recap.record**', async (route) => {
      await route.fetch();
      await route.abort();
    });
    await save(page, data);
    await expect(page.getByText(/flight added/i)).toBeVisible();
    expect((await record())?.airportIds).toEqual([from.id, to.id]);
    await page.unroute('**/api/trpc/recap.record**');
    await page.reload();
    await expect(page.getByTestId('statistics-button')).toBeVisible();
    await save(page, data, '2024-06-03');
    await expect(page.getByText(/flight added/i)).toBeVisible();
    await expect(moment(page)).toHaveCount(0);
  });

  test('restores a passport after a failed dismissal and permits a retry', async ({
    page,
  }) => {
    const { user, add, record } = await account();
    await add('2026-03-07');
    await date(page, '2026-12-20');
    await login(page, user);
    const dismiss = page.getByRole('button', { name: 'Hide until next year' });
    await page.route('**/api/trpc/recap.dismiss**', (route) => route.abort(), {
      times: 1,
    });
    await dismiss.click();
    await expect(page.getByText('Could not hide your passport')).toBeVisible();
    await expect(passport(page)).toBeVisible();
    expect((await record())?.dismissedYear).toBeNull();
    await dismiss.click();
    await expect.poll(async () => (await record())?.dismissedYear).toBe(2026);
    await expect(passport(page)).toHaveCount(0);
  });
});

test('forgets a deleted flight with the list open and stamps the airports again', async ({
  page,
}) => {
  const data = await account();
  const { user, add, record } = data;
  await add('2024-06-02');
  await login(page, user);
  await expect.poll(record).toBeTruthy();
  await page.getByTestId('list-flights-button').click();
  await page.getByTestId('flight-actions-button').click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  const confirm = page.getByRole('dialog').filter({
    has: page.getByRole('heading', { name: 'Delete flight', exact: true }),
  });
  await confirm.getByRole('textbox').fill('JFK-LHR');
  await confirm
    .getByRole('button', { name: 'Delete flight', exact: true })
    .click();
  await expect(page.getByText(/no flights yet/i)).toBeVisible();
  await expect.poll(async () => (await record())?.airportIds).toEqual([]);
  await page.keyboard.press('Escape');
  await save(page, data);
  await expect(moment(page)).toContainText('Stamps 1 and 2');
});
