import { uneval } from 'devalue';

import { airportsFactory } from '@test/factories/airports';
import { flightsFactory } from '@test/factories/flights';
import { usersFactory } from '@test/factories/users';
import { JFK, LHR } from '@test/fixtures/airports';
import { login } from '@test/helpers/auth';
import { isoInstant, latestFlightFor } from '@test/helpers/flight-db';
import { openEditFlightModal } from '@test/helpers/flight-form';
import { expect, test } from '@test/index';

// Leaves the gate at 13:21, takes off at 13:40, lands at 20:02 and parks at
// 20:11, all UTC.
const TRACK = `Timestamp,Latitude,Longitude,Altitude,Speed
2026-12-10T13:20:00Z,40.6413,-73.7781,0,0
2026-12-10T13:21:00Z,40.6423,-73.7781,0,4
2026-12-10T13:39:30Z,40.6500,-73.7900,0,120
2026-12-10T13:40:00Z,40.6600,-73.8000,300,150
2026-12-10T20:01:30Z,51.4700,-0.4400,300,140
2026-12-10T20:02:00Z,51.4700,-0.4500,0,120
2026-12-10T20:10:30Z,51.4710,-0.4600,0,8
2026-12-10T20:11:00Z,51.4720,-0.4600,0,0
`;

test('track times replace a lookup only when asked, and win over a later one', async ({
  page,
}) => {
  const { user } = await usersFactory.create();
  const { airport: from } = await airportsFactory.getOrCreate(JFK);
  const { airport: to } = await airportsFactory.getOrCreate(LHR);
  // As an earlier lookup left it, with the takeoff as the gate departure.
  await flightsFactory.create({
    userId: user.id,
    date: '2026-12-10',
    fromId: from.id,
    toId: to.id,
    flightNumber: 'BA178',
    departure: '2026-12-10T13:40:00.000Z',
  });
  await page.route('**/api/trpc/flight.lookup*', (route) =>
    route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify([
        {
          result: {
            data: uneval([
              {
                from,
                to,
                departure: '2026-12-10T13:40:00.000Z',
                departureTz: from.tz,
                arrival: '2026-12-10T20:05:00.000Z',
                arrivalTz: to.tz,
                departureScheduled: '2026-12-10T13:15:00.000Z',
                arrivalScheduled: '2026-12-10T20:20:00.000Z',
                takeoffActual: '2026-12-10T13:41:00.000Z',
                landingActual: '2026-12-10T20:03:00.000Z',
                departureGate: 'B42',
                airline: null,
                aircraft: null,
                aircraftReg: null,
              },
            ]),
          },
        },
      ]),
    }),
  );
  // The saved track can still be loading when a new one is uploaded.
  let finishLoading = () => {};
  const uploaded = new Promise<void>((resolve) => (finishLoading = resolve));
  await page.route('**/api/trpc/flightTrack.get*', async (route) => {
    await uploaded;
    await route.continue();
  });
  const conflicts = page
    .getByRole('dialog')
    .filter({ hasText: 'Resolve data conflicts' });
  const expectTrackTimes = async () => {
    const saved = await latestFlightFor(user.id, from.id, to.id);
    expect({
      departure: isoInstant(saved.departure),
      takeoff: isoInstant(saved.takeoffActual),
      landing: isoInstant(saved.landingActual),
      arrival: isoInstant(saved.arrival),
    }).toEqual({
      departure: '2026-12-10T13:21:00.000Z',
      takeoff: '2026-12-10T13:40:00.000Z',
      landing: '2026-12-10T20:02:00.000Z',
      arrival: '2026-12-10T20:11:00.000Z',
    });
  };

  await login(page, user);
  let modal = await openEditFlightModal(page);
  await modal.getByRole('button', { name: 'Flight track' }).click();
  await page.locator('input[type="file"]').setInputFiles({
    name: 'BA178.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(TRACK),
  });
  // Only the departure had a time. The track's is selected already.
  await expect(conflicts.getByText('Gate departure')).toBeVisible();
  await expect(
    conflicts.locator('button[aria-pressed="true"]').getByText('Track'),
  ).toBeVisible();
  await conflicts.getByRole('button', { name: 'Apply' }).click();
  const loaded = page.waitForResponse(/flightTrack\.get/);
  finishLoading();
  await loaded;
  await expect(
    page.getByText(
      'Gate departure, takeoff, landing, and gate arrival times filled from track.',
    ),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Done' }).click();
  await modal.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Flight updated successfully')).toBeVisible();
  await expectTrackTimes();

  await page.goto('/');
  modal = await openEditFlightModal(page);
  await modal.getByRole('button', { name: 'Search' }).click();
  await expect(
    page.getByText(/merged new data with no conflicts/),
  ).toBeVisible();
  await expect(conflicts).toBeHidden();
  await modal.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Flight updated successfully')).toBeVisible();
  await expectTrackTimes();
  const { departureGate } = await latestFlightFor(user.id, from.id, to.id);
  expect(departureGate).toBe('B42');
});
