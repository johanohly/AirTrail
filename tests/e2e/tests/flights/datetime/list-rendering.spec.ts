import { airportsFactory } from '@test/factories/airports';
import { flightsFactory } from '@test/factories/flights';
import { preferencesFactory } from '@test/factories/preferences';
import { usersFactory } from '@test/factories/users';
import { JFK, LHR } from '@test/fixtures/airports';
import { signIn } from '@test/helpers/auth';
import { expect, test } from '@test/index';

test.use({ timezoneId: 'Europe/Stockholm' });

test('the flight list shows times in the chosen time zone', async ({
  page,
}) => {
  const { user } = await usersFactory.create();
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
  await signIn(page, user);

  for (const [flightTimeDisplay, departure, arrival] of [
    ['airport', 'Jan 15, 22:30', 'Jan 16, 10:00'],
    ['utc', 'Jan 16, 03:30', 'Jan 16, 10:00'],
    ['system', 'Jan 16, 04:30', 'Jan 16, 11:00'],
  ] as const) {
    await test.step(flightTimeDisplay, async () => {
      await preferencesFactory.set(user.id, {
        timeFormat: '24h',
        dateFormat: 'iso',
        flightTimeDisplay,
      });
      await page.goto('/flights');
      await expect(page.getByTestId('flight-time-departure')).toContainText(
        departure,
      );
      await expect(page.getByTestId('flight-time-arrival')).toContainText(
        arrival,
      );
    });
  }
});
