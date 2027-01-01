import { airportsFactory } from '@test/factories/airports';
import { usersFactory } from '@test/factories/users';
import { CDG, JFK, LHR } from '@test/fixtures/airports';
import { login } from '@test/helpers/auth';
import { chooseFiles, importButton } from '@test/helpers/import';
import { db, expect, test } from '@test/index';

const trip = (...flights: [summary: string, day: string][]) =>
  [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    ...flights.flatMap(([summary, day]) => [
      'BEGIN:VEVENT',
      `SUMMARY:${summary}`,
      `DTSTART:${day}T100000Z`,
      `DTEND:${day}T170000Z`,
      'END:VEVENT',
    ]),
    'END:VCALENDAR',
  ].join('\r\n');

test('a flight that is in two files is imported once', async ({ page }) => {
  for (const airport of [JFK, LHR, CDG])
    await airportsFactory.getOrCreate(airport);
  const { user } = await usersFactory.create();
  await login(page, user);

  const shared: [string, string] = ['BA117 LHR to JFK', '20240501'];
  await chooseFiles(
    page,
    { name: 'new-york.ics', contents: trip(shared) },
    {
      name: 'paris.ics',
      contents: trip(shared, ['BA304 LHR to CDG', '20240610']),
    },
  );
  await expect(page.getByText('3 flights from')).toBeVisible();
  await expect(page.getByText('1 twice in your files')).toBeVisible();
  await importButton(page).click();
  await expect(page.getByText('2 flights added to AirTrail')).toBeVisible();

  const stored = await db
    .selectFrom('flight')
    .innerJoin('flightPassenger', 'flightPassenger.flightId', 'flight.id')
    .select(['date', 'flightNumber'])
    .where('flightPassenger.userId', '=', user.id)
    .orderBy('date')
    .execute();
  expect(stored).toEqual([
    { date: '2024-05-01', flightNumber: 'BA117' },
    { date: '2024-06-10', flightNumber: 'BA304' },
  ]);
});
