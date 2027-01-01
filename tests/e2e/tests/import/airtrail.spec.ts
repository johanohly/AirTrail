import { readFileSync } from 'node:fs';

import { airportsFactory } from '@test/factories/airports';
import { flightsFactory } from '@test/factories/flights';
import { usersFactory, type User } from '@test/factories/users';
import { CDG, JFK, LHR } from '@test/fixtures/airports';
import { login } from '@test/helpers/auth';
import { latestFlightFor } from '@test/helpers/flight-db';
import {
  chooseFiles,
  exportedFlight,
  importButton,
  importFile,
} from '@test/helpers/import';
import { db, expect, test } from '@test/index';

const exportOf = (user: User, flights: object[]) =>
  JSON.stringify({
    users: [
      {
        id: 'exported-user',
        username: user.username,
        displayName: user.displayName,
      },
    ],
    flights,
  });

const storedFlights = (userId: string) =>
  db
    .selectFrom('flight')
    .innerJoin('flightPassenger', 'flightPassenger.flightId', 'flight.id')
    .select([
      'flight.id',
      'date',
      'datePrecision',
      'fromId',
      'toId',
      'note',
      'sortKey',
      'seatNumber',
    ])
    .where('flightPassenger.userId', '=', userId)
    .execute();

test.beforeEach(async () => {
  for (const airport of [JFK, LHR, CDG]) {
    await airportsFactory.getOrCreate(airport);
  }
});

test('a backup restores the flights, in the order they were moved to', async ({
  page,
}) => {
  const { user } = await usersFactory.create();
  const { airport: jfk } = await airportsFactory.getOrCreate(JFK);
  const { airport: lhr } = await airportsFactory.getOrCreate(LHR);
  const { airport: cdg } = await airportsFactory.getOrCreate(CDG);
  // Known only to July 1998, so nothing but the stored order sorts them.
  const ids: number[] = [];
  for (const [from, to, seatNumber] of [
    [jfk, lhr, '12A'],
    [lhr, cdg, '3C'],
    [cdg, jfk, '40K'],
  ] as const) {
    const { flight } = await flightsFactory.create({
      userId: user.id,
      date: '1998-07-01',
      datePrecision: 'month',
      fromId: from.id,
      toId: to.id,
      note: `To ${to.iata}`,
      passenger: { seatNumber },
    });
    ids.push(flight.id);
  }
  const newestFirst = async (userId: string) =>
    (await storedFlights(userId))
      .sort((a, b) => (b.sortKey ?? b.id) - (a.sortKey ?? a.id))
      .map(({ id: _id, sortKey: _sortKey, ...flight }) => flight);

  await login(page, user);
  await page.getByTestId('list-flights-button').click();
  await page
    .locator(`#flight-list-row-${ids[0]}`)
    .getByTestId('flight-actions-button')
    .click();
  await page.getByRole('menuitem', { name: 'Move later' }).click();
  await expect(page.locator('[id^="flight-list-row-"]').nth(1)).toHaveId(
    `flight-list-row-${ids[0]}`,
  );
  const expected = await newestFirst(user.id);
  expect(expected.map(({ seatNumber }) => seatNumber)).toEqual([
    '40K',
    '12A',
    '3C',
  ]);

  await page.keyboard.press('Escape');
  await page.locator('#settings-button').first().click();
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: '.json' }).click(),
  ]);
  const backup = JSON.parse(readFileSync(await download.path(), 'utf8'));

  // The same file, restored to a new account.
  const { user: other } = await usersFactory.create();
  backup.users = backup.users.map((exported: object) => ({
    ...exported,
    username: other.username,
    displayName: other.displayName,
  }));
  await login(page, other);
  await importFile(page, JSON.stringify(backup));
  await expect(page.getByText('3 flights added to AirTrail')).toBeVisible();
  expect(await newestFirst(other.id)).toEqual(expected);
});

test('look-alike flights are each imported once, whatever else is in the file', async ({
  page,
}) => {
  const { user } = await usersFactory.create();
  const day = (index: number) =>
    exportedFlight(JFK.icao, LHR.icao, {
      date: new Date(Date.UTC(2020, 0, index + 1)).toISOString().slice(0, 10),
      datePrecision: 'day',
    });
  const trip = (note: string) =>
    exportedFlight(JFK.icao, LHR.icao, {
      date: '1998-01-01',
      datePrecision: 'year',
      note,
    });
  // The server rejects this one, so the client retries its batch in parts.
  const invalid = exportedFlight(JFK.icao, LHR.icao, {
    date: '2020-06-01',
    datePrecision: 'day',
    departure: '2020-06-01T10:00:00.000Z',
    arrival: '2020-06-01T08:00:00.000Z',
  });
  // More than one batch of 50, with a look-alike at either end.
  const file = exportOf(user, [
    trip('Spring trip'),
    ...Array.from({ length: 20 }, (_, index) => day(index)),
    invalid,
    ...Array.from({ length: 40 }, (_, index) => day(index + 20)),
    trip('Autumn trip'),
  ]);

  const expectEachOnce = async () => {
    const notes = (await storedFlights(user.id)).map(({ note }) => note);
    expect(notes).toHaveLength(62);
    expect(notes).toEqual(
      expect.arrayContaining(['Spring trip', 'Autumn trip']),
    );
  };
  await login(page, user);
  await importFile(page, file);
  await expect(page.getByText('62 flights added to AirTrail')).toBeVisible();
  await page
    .getByRole('button', { name: "1 flight can't be imported" })
    .click();
  await expect(page.getByText('Arrival must be after departure')).toBeVisible();
  await expectEachOnce();

  // The same file again has nothing new, and the check says so.
  await login(page, user);
  await chooseFiles(page, { name: 'flights.json', contents: file });
  await expect(page.getByText('You already have all 62 flights')).toBeVisible();
  await expect(importButton(page)).toHaveCount(0);
  await expectEachOnce();
});

test('a file with a detailed track larger than 5 MB is imported', async ({
  page,
}) => {
  const POINTS = 60_000;
  const start = Date.parse('2024-05-01T10:00:00Z') / 1000;
  const coordinates = Array.from({ length: POINTS }, (_, i) => {
    const f = i / (POINTS - 1);
    return [
      +(JFK.lon + (LHR.lon - JFK.lon) * f).toFixed(5),
      +(JFK.lat + (LHR.lat - JFK.lat) * f).toFixed(5),
      Math.round(Math.sin(Math.PI * f) * 11_000),
    ];
  });
  const { user } = await usersFactory.create();
  const file = JSON.stringify(
    JSON.parse(
      exportOf(user, [
        exportedFlight(JFK.icao, LHR.icao, {
          date: '2024-05-01',
          departure: '2024-05-01T10:00:00.000Z',
          arrival: '2024-05-01T16:40:00.000Z',
          duration: 24_000,
          track: {
            coordinates,
            times: coordinates.map((_, i) => start + i),
            sourceFormat: 'gpx',
            sourceName: null,
          },
        }),
      ]),
    ),
    null,
    2,
  );
  expect(file.length).toBeGreaterThan(5 * 1024 * 1024);

  await login(page, user);
  await importFile(page, file);
  await expect(page.getByText('1 flight added to AirTrail')).toBeVisible();

  const { airport: from } = await airportsFactory.getOrCreate(JFK);
  const { airport: to } = await airportsFactory.getOrCreate(LHR);
  const flight = await latestFlightFor(user.id, from.id, to.id);
  const { pointCount } = await db
    .selectFrom('flightTrack')
    .select('pointCount')
    .where('flightId', '=', flight.id)
    .executeTakeFirstOrThrow();
  expect(pointCount).toBe(POINTS);
});
