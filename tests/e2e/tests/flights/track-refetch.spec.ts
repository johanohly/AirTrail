import type { Page } from '@playwright/test';
import { db } from '@test/db';
import { airportsFactory } from '@test/factories/airports';
import { flightsFactory } from '@test/factories/flights';
import { usersFactory } from '@test/factories/users';
import { JFK, LHR } from '@test/fixtures/airports';
import { login } from '@test/helpers/auth';
import { expect, test } from '@test/index';

const track = {
  coordinates: [
    [-73.78, 40.64, 0],
    [-40, 52, 11_000],
    [-0.45, 51.47, 0],
  ],
};

/** Two flights of one route, the newest with a track. */
const createFlights = async (userId: string) => {
  const { airport: from } = await airportsFactory.getOrCreate(JFK);
  const { airport: to } = await airportsFactory.getOrCreate(LHR);
  const create = (date: string) =>
    flightsFactory.create({ userId, date, fromId: from.id, toId: to.id });
  await create('2024-01-15');
  const { flight: tracked } = await create('2024-02-15');
  await db
    .insertInto('flightTrack')
    .values({
      flightId: tracked.id,
      track,
      sourceFormat: 'kml',
      pointCount: track.coordinates.length,
    })
    .execute();
  return tracked.id;
};

/** Opens the map's flight settings, which offer track options only with tracks. */
const openTrackSettings = async (page: Page) => {
  await page.getByRole('button', { name: 'Map appearance' }).click();
  await page.getByRole('tab', { name: 'Flights' }).click();
  await expect(page.getByText('Routes', { exact: true })).toBeVisible();
};

test('deleting a tracked flight clears its track without refetching the rest', async ({
  page,
}) => {
  const { user } = await usersFactory.create();
  const trackedId = await createFlights(user.id);

  let trackRequests = 0;
  page.on('request', (request) => {
    if (request.url().includes('flightTrack.list')) trackRequests++;
  });

  await login(page, user);
  await openTrackSettings(page);
  await expect(page.getByText('Tracks', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  expect(trackRequests).toBe(1);

  await page.getByTestId('list-flights-button').click();
  await page
    .locator(`#flight-list-row-${trackedId}`)
    .getByTestId('flight-actions-button')
    .click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  const confirmation = page.getByRole('dialog').filter({
    has: page.getByRole('heading', { name: 'Delete flight', exact: true }),
  });
  await confirmation.getByRole('textbox').fill('JFK-LHR');
  await confirmation.getByRole('button', { name: 'Delete flight' }).click();

  await expect(page.locator(`#flight-list-row-${trackedId}`)).toHaveCount(0);
  expect(trackRequests).toBe(1);

  await page.keyboard.press('Escape');
  await openTrackSettings(page);
  await expect(page.getByText('Tracks', { exact: true })).toHaveCount(0);
});
