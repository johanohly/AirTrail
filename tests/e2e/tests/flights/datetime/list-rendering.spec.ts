import { airportsFactory } from '@test/factories/airports';
import { flightsFactory } from '@test/factories/flights';
import { preferencesFactory } from '@test/factories/preferences';
import { usersFactory } from '@test/factories/users';
import { JFK, LHR } from '@test/fixtures/airports';
import { login } from '@test/helpers/auth';
import { expect, test } from '@test/index';

// One canonical flight, varied across `flightTimeDisplay` prefs without
// re-entering data. This isolates the rendering layer in ListFlightsModal:
// same DB row, three different rendered wall-clocks. If any of these assertions
// drift, the bug is in TimeDisplay / formatting — not in input/storage.
//
// Flight: JFK → LHR on 2024-01-15 (no DST anywhere relevant).
//   Stored departure: 2024-01-16T03:30:00Z   (22:30 EST on Jan 15)
//   Stored arrival:   2024-01-16T10:00:00Z   (10:00 GMT)
//
// The desktop list intentionally uses a compact short-month date even when
// dateFormat=iso. The clock and timezone still follow the user's preferences.
// Expected rendered wall-clocks (timeFormat=24h, dateFormat=iso):
//   airport: dep "Jan 15, 22:30" (JFK)  | arr "Jan 16, 10:00" (LHR)
//   utc:     dep "Jan 16, 03:30"        | arr "Jan 16, 10:00"
//   system:  dep "Jan 16, 04:30"        | arr "Jan 16, 11:00"  (Stockholm = CET, UTC+1)
test.describe('Flight list time rendering', () => {
  test.use({ timezoneId: 'Europe/Stockholm' });

  const seed = async (
    page: Parameters<typeof login>[0],
    display: 'airport' | 'utc' | 'system',
  ) => {
    const { user } = await usersFactory.create();
    await preferencesFactory.set(user.id, {
      timeFormat: '24h',
      dateFormat: 'iso',
      flightTimeDisplay: display,
    });
    const { airport: from } = await airportsFactory.getOrCreate(JFK);
    const { airport: to } = await airportsFactory.getOrCreate(LHR);
    await flightsFactory.create({
      userId: user.id,
      date: '2024-01-15',
      fromId: from.id,
      toId: to.id,
      departure: '2024-01-16T03:30:00.000Z',
      arrival: '2024-01-16T10:00:00.000Z',
      duration: 23_400,
    });
    await login(page, user);
  };

  const openListAndRead = async (page: Parameters<typeof login>[0]) => {
    await page.getByTestId('list-flights-button').click();
    await expect(page.getByText(/all flights/i)).toBeVisible({ timeout: 5000 });
    const dep = page.getByTestId('flight-time-departure').first();
    const arr = page.getByTestId('flight-time-arrival').first();
    await expect(dep).toBeVisible();
    return { dep, arr };
  };

  test('airport: shows each endpoint in its airport-local time', async ({
    page,
  }) => {
    await seed(page, 'airport');
    const { dep, arr } = await openListAndRead(page);
    await expect(dep).toContainText('22:30');
    await expect(dep).toContainText('Jan 15');
    await expect(arr).toContainText('10:00');
    await expect(arr).toContainText('Jan 16');
  });

  test('utc: shows both endpoints in UTC', async ({ page }) => {
    await seed(page, 'utc');
    const { dep, arr } = await openListAndRead(page);
    await expect(dep).toContainText('03:30');
    await expect(dep).toContainText('Jan 16');
    await expect(arr).toContainText('10:00');
    await expect(arr).toContainText('Jan 16');
  });

  test('system: shows both endpoints in the browser timezone (CET, UTC+1)', async ({
    page,
  }) => {
    await seed(page, 'system');
    const { dep, arr } = await openListAndRead(page);
    await expect(dep).toContainText('04:30');
    await expect(dep).toContainText('Jan 16');
    await expect(arr).toContainText('11:00');
    await expect(arr).toContainText('Jan 16');
  });
});

// The same route with a recorded schedule. The list keeps showing the actual
// time, and its tooltip gives the verdict with the schedule beside each zone.
//
// Departure: actual 2024-01-16T03:30Z / scheduled 03:00Z  (30 min late)
// JFK (EST, UTC-5): scheduled 22:00, actual 22:30.
test.describe('Flight list scheduled times', () => {
  test.use({ timezoneId: 'Europe/Stockholm' });

  test('tooltip shows the delay and the schedule in each zone', async ({
    page,
  }) => {
    const { user } = await usersFactory.create();
    await preferencesFactory.set(user.id, {
      timeFormat: '24h',
      dateFormat: 'iso',
      flightTimeDisplay: 'airport',
    });
    const { airport: from } = await airportsFactory.getOrCreate(JFK);
    const { airport: to } = await airportsFactory.getOrCreate(LHR);
    await flightsFactory.create({
      userId: user.id,
      date: '2024-01-15',
      fromId: from.id,
      toId: to.id,
      departure: '2024-01-16T03:30:00.000Z',
      departureScheduled: '2024-01-16T03:00:00.000Z',
      arrival: '2024-01-16T10:00:00.000Z',
      duration: 23_400,
    });
    await login(page, user);

    await page.getByTestId('list-flights-button').click();
    const dep = page.getByTestId('flight-time-departure').first();
    await expect(dep).toContainText('Jan 15, 22:30');
    await dep.getByText('22:30').hover();

    const tooltip = page.getByTestId('time-display-tooltip');
    await expect(tooltip).toContainText('30 min late');
    const jfk = tooltip.getByRole('button').filter({ hasText: 'JFK' });
    await expect(jfk.locator('s')).toContainText('22:00');
    await expect(jfk).toContainText('22:30');
    const utc = tooltip.getByRole('button').filter({ hasText: 'UTC' });
    await expect(utc.locator('s')).toContainText('03:00');
  });

  // Departure: actual 2024-01-16T05:30Z / scheduled 04:45Z (45 min late).
  // At JFK the delay crosses midnight (scheduled 23:45 Jan 15, actual 00:30
  // Jan 16), in UTC it doesn't.
  test('tooltip dates a schedule that falls on another day', async ({
    page,
  }) => {
    const { user } = await usersFactory.create();
    await preferencesFactory.set(user.id, {
      timeFormat: '24h',
      dateFormat: 'iso',
      flightTimeDisplay: 'airport',
    });
    const { airport: from } = await airportsFactory.getOrCreate(JFK);
    const { airport: to } = await airportsFactory.getOrCreate(LHR);
    await flightsFactory.create({
      userId: user.id,
      date: '2024-01-15',
      fromId: from.id,
      toId: to.id,
      departure: '2024-01-16T05:30:00.000Z',
      departureScheduled: '2024-01-16T04:45:00.000Z',
      arrival: '2024-01-16T12:00:00.000Z',
      duration: 23_400,
    });
    await login(page, user);

    await page.getByTestId('list-flights-button').click();
    const dep = page.getByTestId('flight-time-departure').first();
    await dep.getByText('00:30').hover();

    const tooltip = page.getByTestId('time-display-tooltip');
    await expect(tooltip).toContainText('45 min late');
    const jfk = tooltip.getByRole('button').filter({ hasText: 'JFK' });
    await expect(jfk.locator('s')).toContainText('2024-01-15 23:45');
    const utc = tooltip.getByRole('button').filter({ hasText: 'UTC' });
    await expect(utc.locator('s')).toHaveText(/^\s*Scheduled\s*04:45\s*$/);
  });
});
