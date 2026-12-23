import type { Page } from '@playwright/test';
import { db } from '@test/db';
import { airportsFactory } from '@test/factories/airports';
import { usersFactory } from '@test/factories/users';
import { JFK, LHR } from '@test/fixtures/airports';
import { login } from '@test/helpers/auth';
import { expect, test } from '@test/index';

const flight = (date: string, datePrecision: string, note: string | null) => ({
  date,
  datePrecision,
  departure: null,
  arrival: null,
  duration: null,
  flightNumber: null,
  aircraftReg: null,
  note,
  from: { code: JFK.icao },
  to: { code: LHR.icao },
  airline: null,
  aircraft: null,
  passengers: [
    {
      userId: 'exported-user',
      guestName: null,
      seat: null,
      seatNumber: null,
      seatClass: null,
      flightReason: null,
    },
  ],
});

const importFile = async (page: Page, contents: object) => {
  await page.goto('/');
  await page.locator('#settings-button').first().click();
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await page.locator('label[for="airtrail"]').click();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.locator('#file').setInputFiles({
    name: 'airtrail.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(contents)),
  });
  await page.getByRole('button', { name: 'Next' }).click();
  await page
    .getByRole('button', { name: 'Import', exact: true })
    .last()
    .click();
  await page.getByRole('button', { name: 'Continue Import' }).click();
  await expect(page.getByText('Import Complete')).toBeVisible();
};

test('imports both of two flights known only by the same year', async ({
  page,
}) => {
  const { user } = await usersFactory.create();
  await airportsFactory.getOrCreate(JFK);
  await airportsFactory.getOrCreate(LHR);
  await login(page, user);

  // Enough flights in between that the two would be sent in separate batches.
  const days = Array.from({ length: 60 }, (_, i) =>
    new Date(Date.UTC(2020, 0, i + 1)).toISOString().slice(0, 10),
  );
  const file = {
    users: [
      {
        id: 'exported-user',
        username: user.username,
        displayName: user.displayName,
      },
    ],
    flights: [
      flight('1998-01-01', 'year', 'Spring trip'),
      ...days.map((day) => flight(day, 'day', null)),
      flight('1998-01-01', 'year', 'Autumn trip'),
    ],
  };
  const storedNotes = async () => {
    const rows = await db
      .selectFrom('flight')
      .innerJoin('flightPassenger', 'flightPassenger.flightId', 'flight.id')
      .select('note')
      .where('flightPassenger.userId', '=', user.id)
      .execute();
    return rows.map(({ note }) => note);
  };

  await importFile(page, file);
  const notes = await storedNotes();
  expect(notes).toHaveLength(62);
  expect(notes).toEqual(expect.arrayContaining(['Spring trip', 'Autumn trip']));

  // Importing the same file again adds nothing.
  await importFile(page, file);
  expect(await storedNotes()).toHaveLength(62);
});

test('keeps both look-alikes when a batch is retried after a failure', async ({
  page,
}) => {
  const { user } = await usersFactory.create();
  await airportsFactory.getOrCreate(JFK);
  await airportsFactory.getOrCreate(LHR);
  await login(page, user);

  const days = Array.from({ length: 40 }, (_, i) =>
    flight(
      new Date(Date.UTC(2020, 0, i + 1)).toISOString().slice(0, 10),
      'day',
      null,
    ),
  );
  // The server rejects this one, so the client retries the batch in parts.
  const invalid = {
    ...flight('2020-03-01', 'day', 'Invalid'),
    departure: '2020-03-01T10:00:00.000Z',
    arrival: '2020-03-01T08:00:00.000Z',
  };
  await importFile(page, {
    users: [
      {
        id: 'exported-user',
        username: user.username,
        displayName: user.displayName,
      },
    ],
    flights: [
      flight('1998-01-01', 'year', 'Spring trip'),
      ...days.slice(0, 20),
      invalid,
      ...days.slice(20),
      flight('1998-01-01', 'year', 'Autumn trip'),
    ],
  });

  const rows = await db
    .selectFrom('flight')
    .innerJoin('flightPassenger', 'flightPassenger.flightId', 'flight.id')
    .select('note')
    .where('flightPassenger.userId', '=', user.id)
    .execute();
  expect(rows).toHaveLength(42);
  expect(rows.map(({ note }) => note)).toEqual(
    expect.arrayContaining(['Spring trip', 'Autumn trip']),
  );
});
