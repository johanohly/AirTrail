import type { Locator, Page } from '@playwright/test';

import { db } from '@test/db';
import { airportsFactory } from '@test/factories/airports';
import { flightsFactory } from '@test/factories/flights';
import { usersFactory } from '@test/factories/users';
import { login } from '@test/helpers/auth';
import { fillTimeField } from '@test/helpers/datetime';
import { isoInstant } from '@test/helpers/flight-db';
import { openEditFlightModal } from '@test/helpers/flight-form';
import { expect, test } from '@test/index';

// Month and day are both 12, so typing "12" back restores whichever part
// the Backspace deleted.
const createFlight = async (page: Page) => {
  const { user } = await usersFactory.create();
  const { airport: vie } = await airportsFactory.getOrCreate({
    icao: 'LOWW',
    name: 'Vienna International Airport',
    municipality: 'Vienna',
    lat: 48.11,
    lon: 16.57,
    country: 'AT',
    continent: 'EU',
    tz: 'Europe/Vienna',
    type: 'large_airport',
    iata: 'VIE',
  });
  const { airport: stn } = await airportsFactory.getOrCreate({
    icao: 'EGSS',
    name: 'London Stansted Airport',
    municipality: 'London',
    lat: 51.885,
    lon: 0.235,
    country: 'GB',
    continent: 'EU',
    tz: 'Europe/London',
    type: 'large_airport',
    iata: 'STN',
  });
  const { flight } = await flightsFactory.create({
    userId: user.id,
    date: '2026-12-12',
    fromId: vie.id,
    toId: stn.id,
    departure: '2026-12-12T11:05:00.000Z',
    arrival: '2026-12-12T15:10:00.000Z',
    departureScheduled: '2026-12-12T11:00:00.000Z',
    arrivalScheduled: '2026-12-12T15:00:00.000Z',
    duration: 4 * 3600 + 5 * 60,
  });

  await login(page, user);
  return { flight, modal: await openEditFlightModal(page) };
};

// On touch devices the cell's native date-time input takes the taps, so
// typing happens there.
const nativeInput = (modal: Locator, field: 'arrival' | 'departureScheduled') =>
  modal
    .getByTestId(`timetable-${field}`)
    .locator('> input[type="datetime-local"]')
    .filter({ visible: true });

test('cleared times are removed and retyped ones kept', async ({ page }) => {
  const { flight, modal } = await createFlight(page);

  const departure = modal
    .getByTestId('timetable-departure')
    .locator('> button')
    .filter({ visible: true });
  await departure.click();
  await page.getByRole('button', { name: 'Clear', exact: true }).click();
  await expect(departure).toHaveText('Add time');

  // One Backspace leaves the native input half-filled.
  const arrival = nativeInput(modal, 'arrival');
  await arrival.focus();
  await arrival.press('Backspace');

  const departureScheduled = nativeInput(modal, 'departureScheduled');
  await departureScheduled.focus();
  await departureScheduled.press('Backspace');
  await departureScheduled.pressSequentially('12');

  // Typed without a date, so it lands on the day of departure.
  await modal
    .locator('.grid')
    .filter({ has: page.getByText('Landing', { exact: true }) })
    .filter({ visible: true })
    .last()
    .getByRole('button')
    .last()
    .click();
  const landing = page
    .locator('[data-popover-content]')
    .filter({ hasText: 'Landing time' });
  await expect(landing.locator('[data-segment]').first()).toBeFocused();
  await fillTimeField(landing, '2:50 pm');
  await page.keyboard.press('Escape');

  await modal.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Flight updated successfully')).toBeVisible();

  const saved = await db
    .selectFrom('flight')
    .select([
      'departure',
      'arrival',
      'departureScheduled',
      'arrivalScheduled',
      'landingActual',
    ])
    .where('id', '=', flight.id)
    .executeTakeFirstOrThrow();
  expect(saved.departure).toBeNull();
  expect(saved.arrival).toBeNull();
  expect(isoInstant(saved.departureScheduled)).toBe('2026-12-12T11:00:00.000Z');
  expect(isoInstant(saved.arrivalScheduled)).toBe('2026-12-12T15:00:00.000Z');
  expect(isoInstant(saved.landingActual)).toBe('2026-12-12T14:50:00.000Z');
});
