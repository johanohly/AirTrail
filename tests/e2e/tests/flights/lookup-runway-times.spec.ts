import { uneval } from 'devalue';

import { airportsFactory } from '@test/factories/airports';
import { usersFactory } from '@test/factories/users';
import { login } from '@test/helpers/auth';
import { latestFlightFor } from '@test/helpers/flight-db';
import {
  openAddFlightModal,
  submitFlightForm,
} from '@test/helpers/flight-form';
import { db, expect, test } from '@test/index';

test.describe('Flight lookup', () => {
  test('saves takeoff and landing from the lookup', async ({ page }) => {
    const { user } = await usersFactory.create();
    const { airport: cph } = await airportsFactory.getOrCreate({
      icao: 'EKCH',
      iata: 'CPH',
      name: 'Copenhagen Airport',
      lat: 55.618,
      lon: 12.656,
      country: 'DK',
      continent: 'EU',
      tz: 'Europe/Copenhagen',
      type: 'large_airport',
    });
    const { airport: aal } = await airportsFactory.getOrCreate({
      icao: 'EKYT',
      iata: 'AAL',
      name: 'Aalborg Airport',
      lat: 57.093,
      lon: 9.849,
      country: 'DK',
      continent: 'EU',
      tz: 'Europe/Copenhagen',
      type: 'medium_airport',
    });

    // SK 1213 on 2026-12-12 as the lookup returns it once it has landed.
    const lookupResult = {
      from: cph,
      to: aal,
      departure: '2026-12-12T12:50:00.000Z',
      departureTz: 'Europe/Copenhagen',
      arrival: '2026-12-12T13:48:00.000Z',
      arrivalTz: 'Europe/Copenhagen',
      departureScheduled: '2026-12-12T12:10:00.000Z',
      arrivalScheduled: '2026-12-12T13:00:00.000Z',
      takeoffActual: '2026-12-12T13:17:00.000Z',
      landingActual: '2026-12-12T13:48:00.000Z',
      airline: null,
      aircraft: null,
      aircraftReg: null,
    };
    await page.route('**/api/trpc/flight.lookup*', (route) =>
      route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify([{ result: { data: uneval([lookupResult]) } }]),
      }),
    );

    await login(page, user);
    await page.goto('/');
    const modal = await openAddFlightModal(page);
    await modal.getByLabel('Flight Number').fill('SK1213');
    await modal.getByRole('button', { name: 'Search' }).click();
    await expect(page.getByText(/merged new data/i)).toBeVisible();

    await submitFlightForm(page, modal);

    const { id } = await latestFlightFor(user.id, cph.id, aal.id);
    const saved = await db
      .selectFrom('flight')
      .select(['takeoffActual', 'landingActual'])
      .where('id', '=', id)
      .executeTakeFirstOrThrow();
    expect(new Date(saved.takeoffActual!).toISOString()).toBe(
      '2026-12-12T13:17:00.000Z',
    );
    expect(new Date(saved.landingActual!).toISOString()).toBe(
      '2026-12-12T13:48:00.000Z',
    );
  });
});
