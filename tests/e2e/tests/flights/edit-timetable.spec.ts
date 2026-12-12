import { db } from '@test/db';
import { airportsFactory } from '@test/factories/airports';
import { flightsFactory } from '@test/factories/flights';
import { usersFactory } from '@test/factories/users';
import { login } from '@test/helpers/auth';
import { isoInstant } from '@test/helpers/flight-db';
import { openEditFlightModal } from '@test/helpers/flight-form';
import { expect, test } from '@test/index';

test.describe('Edit flight timetable', () => {
  test('saves after deleting the actual times by hand', async ({ page }) => {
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
      date: '2026-12-10',
      fromId: vie.id,
      toId: stn.id,
      departure: '2026-12-10T11:05:00.000Z',
      arrival: '2026-12-10T15:10:00.000Z',
      departureScheduled: '2026-12-10T11:00:00.000Z',
      arrivalScheduled: '2026-12-10T15:00:00.000Z',
      duration: 4 * 3600 + 5 * 60,
    });

    await page.goto('/');
    const modal = await openEditFlightModal(page);

    // On touch devices the cell's native date-time input takes the taps, so
    // deleting digits happens there. One Backspace leaves it half-filled.
    for (const field of ['departure', 'arrival']) {
      const nativeInput = modal
        .locator(
          `div:has(> input[name="${field}"]) > input[type="datetime-local"]`,
        )
        .filter({ visible: true });
      await nativeInput.focus();
      await nativeInput.press('Backspace');
    }

    await modal.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Flight updated successfully')).toBeVisible();

    const saved = await db
      .selectFrom('flight')
      .select([
        'departure',
        'arrival',
        'departureScheduled',
        'arrivalScheduled',
      ])
      .where('id', '=', flight.id)
      .executeTakeFirstOrThrow();
    expect(saved.departure).toBeNull();
    expect(saved.arrival).toBeNull();
    expect(isoInstant(saved.departureScheduled)).toBe(
      '2026-12-10T11:00:00.000Z',
    );
    expect(isoInstant(saved.arrivalScheduled)).toBe('2026-12-10T15:00:00.000Z');
  });
});
