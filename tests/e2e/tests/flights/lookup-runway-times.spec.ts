import { uneval } from 'devalue';

import { airportsFactory } from '@test/factories/airports';
import { flightsFactory } from '@test/factories/flights';
import { usersFactory } from '@test/factories/users';
import { JFK, LHR } from '@test/fixtures/airports';
import { login } from '@test/helpers/auth';
import { isoInstant, latestFlightFor } from '@test/helpers/flight-db';
import {
  openAddFlightModal,
  openEditFlightModal,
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
    const modal = await openAddFlightModal(page);
    await modal.getByLabel('Flight Number').fill('SK1213');
    await modal.getByRole('button', { name: 'Search' }).click();
    // Searched without a date, so the day has to be confirmed first.
    await expect(modal.getByText('Check the date')).toBeVisible();
    await modal.getByRole('button', { name: 'CPH → AAL' }).click();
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

  test('settles conflicts before anything is saved', async ({ page }) => {
    const { user } = await usersFactory.create();
    const { airport: from } = await airportsFactory.getOrCreate(JFK);
    const { airport: to } = await airportsFactory.getOrCreate(LHR);
    await flightsFactory.create({
      userId: user.id,
      date: '2026-12-10',
      fromId: from.id,
      toId: to.id,
      flightNumber: 'BA178',
      departure: '2026-12-10T13:00:00.000Z',
    });

    const result = (day: string) => ({
      from,
      to,
      departure: `2026-12-${day}T13:20:00.000Z`,
      departureTz: from.tz,
      arrival: `2026-12-${day}T20:20:00.000Z`,
      arrivalTz: to.tz,
      departureScheduled: null,
      arrivalScheduled: null,
      departureGate: 'B42',
      airline: null,
      aircraft: null,
      aircraftReg: null,
    });
    await page.route('**/api/trpc/flight.lookup*', (route) =>
      route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify([
          { result: { data: uneval([result('10'), result('11')]) } },
        ]),
      }),
    );

    await login(page, user);
    const modal = await openEditFlightModal(page);
    await modal.getByRole('button', { name: 'Search' }).click();
    await modal.getByRole('button', { name: 'JFK → LHR' }).first().click();

    const conflicts = page
      .getByRole('dialog')
      .filter({ hasText: 'Resolve data conflicts' });
    // The list of filled in values leaves out the airports, which matched.
    await expect(conflicts.getByText('B42')).toBeVisible();
    await expect(conflicts.getByText('Departure airport')).toBeHidden();
    await conflicts.getByRole('button', { name: 'Apply' }).click();
    await expect(conflicts).toBeHidden();

    await modal.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Flight updated successfully')).toHaveCount(1);
    const { departure } = await latestFlightFor(user.id, from.id, to.id);
    expect(isoInstant(departure)).toBe('2026-12-10T13:20:00.000Z');
  });
});
