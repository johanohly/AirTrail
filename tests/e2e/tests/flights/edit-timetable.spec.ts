import type { Locator, Page } from '@playwright/test';

import { db } from '@test/db';
import { airportsFactory } from '@test/factories/airports';
import { flightsFactory } from '@test/factories/flights';
import { usersFactory } from '@test/factories/users';
import { login } from '@test/helpers/auth';
import { isoInstant } from '@test/helpers/flight-db';
import { openEditFlightModal } from '@test/helpers/flight-form';
import { expect, test } from '@test/index';

// Month and day are both 12, so typing "12" back restores whichever part
// the Backspace deleted.
const createFlight = async (page: Page) => {
  const { user } = await usersFactory.create();
  await login(page, user);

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

  await page.goto('/');
  return { flight, modal: await openEditFlightModal(page) };
};

// On touch devices the cell's native date-time input takes the taps, so
// typing happens there.
const nativeInput = (modal: Locator, field: 'departure' | 'arrival') =>
  modal
    .locator(`div:has(> input[name="${field}"]) > input[type="datetime-local"]`)
    .filter({ visible: true });

const readTimes = (id: number) =>
  db
    .selectFrom('flight')
    .select(['departure', 'arrival', 'departureScheduled', 'arrivalScheduled'])
    .where('id', '=', id)
    .executeTakeFirstOrThrow();

test.describe('Edit flight timetable', () => {
  test('saves after deleting the actual times by hand', async ({ page }) => {
    const { flight, modal } = await createFlight(page);

    // One Backspace leaves the native input half-filled.
    for (const field of ['departure', 'arrival'] as const) {
      const input = nativeInput(modal, field);
      await input.focus();
      await input.press('Backspace');
    }

    await modal.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Flight updated successfully')).toBeVisible();

    const saved = await readTimes(flight.id);
    expect(saved.departure).toBeNull();
    expect(saved.arrival).toBeNull();
    expect(isoInstant(saved.departureScheduled)).toBe(
      '2026-12-12T11:00:00.000Z',
    );
    expect(isoInstant(saved.arrivalScheduled)).toBe('2026-12-12T15:00:00.000Z');
  });

  test('keeps a time when one part is deleted and typed again', async ({
    page,
  }) => {
    const { flight, modal } = await createFlight(page);

    const input = nativeInput(modal, 'departure');
    await input.focus();
    await input.press('Backspace');
    await input.pressSequentially('12');

    await modal.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Flight updated successfully')).toBeVisible();

    const saved = await readTimes(flight.id);
    expect(isoInstant(saved.departure)).toBe('2026-12-12T11:05:00.000Z');
  });

  test('shows the date on the gate departure times only', async ({ page }) => {
    const { modal } = await createFlight(page);

    // Format the date the way the browser does, so the test runs in any locale.
    const expectedDate = await page.evaluate(() =>
      new Intl.DateTimeFormat(undefined, {
        day: 'numeric',
        month: 'short',
        timeZone: 'Europe/Vienna',
      }).format(new Date('2026-12-12T11:00:00.000Z')),
    );

    const trigger = (field: string) =>
      modal
        .locator(`div:has(> input[name="${field}"]) > button`)
        .filter({ visible: true });
    for (const field of ['departureScheduled', 'departure']) {
      await expect(trigger(field)).toContainText(expectedDate);
    }
    for (const field of ['arrivalScheduled', 'arrival']) {
      await expect(trigger(field)).toBeVisible();
      await expect(trigger(field)).not.toContainText(expectedDate);
    }
  });

  test('clears a time from its picker', async ({ page }) => {
    const { flight, modal } = await createFlight(page);

    const trigger = modal
      .locator('div:has(> input[name="departure"]) > button')
      .filter({ visible: true });
    await trigger.click();
    await page.getByRole('button', { name: 'Clear', exact: true }).click();
    await expect(trigger).toBeFocused();
    await expect(trigger).toHaveText('Add time');

    await modal.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Flight updated successfully')).toBeVisible();

    const saved = await readTimes(flight.id);
    expect(saved.departure).toBeNull();
    expect(isoInstant(saved.departureScheduled)).toBe(
      '2026-12-12T11:00:00.000Z',
    );
  });
});
