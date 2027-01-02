import type { Locator } from '@playwright/test';
import { airportsFactory } from '@test/factories/airports';
import { flightsFactory } from '@test/factories/flights';
import { preferencesFactory } from '@test/factories/preferences';
import { usersFactory } from '@test/factories/users';
import { JFK, LHR } from '@test/fixtures/airports';
import { login } from '@test/helpers/auth';
import { fillDateField, fillTimeField } from '@test/helpers/datetime';
import { isoInstant, latestFlightFor } from '@test/helpers/flight-db';
import {
  datetimeField,
  openAddFlightModal,
  openEditFlightModal,
  pickAirport,
  submitFlightForm,
} from '@test/helpers/flight-form';
import { expect, test } from '@test/index';

const expectDate = async (scope: Locator, date: string) => {
  const [year, month, day] = date.split('-').map(Number);
  for (const [part, value] of Object.entries({ year, month, day })) {
    await expect(scope.locator(`[data-segment="${part}"]`)).toHaveText(
      new RegExp(`^\\s*0?${value}\\s*$`),
    );
  }
};

test('a date typed day first is not limited by the current month', async ({
  page,
}) => {
  // The empty field starts from today: a 30-day month outside a leap year.
  await page.clock.setFixedTime(new Date('2026-09-15T12:00:00Z'));
  const { user } = await usersFactory.create();
  await login(page, user);
  const modal = await openAddFlightModal(page);

  for (const [field, date] of [
    ['departure', '2025-12-31'],
    ['arrival', '2024-02-29'],
  ] as const) {
    const scope = datetimeField(modal, field);
    await fillDateField(scope, date);
    await expectDate(scope, date);
  }
});

test('a flight can be saved with only its month and year', async ({ page }) => {
  const { user } = await usersFactory.create();
  const { airport: from } = await airportsFactory.getOrCreate(JFK);
  const { airport: to } = await airportsFactory.getOrCreate(LHR);
  await login(page, user);

  const modal = await openAddFlightModal(page);
  await pickAirport(page, modal, 'From', from);
  await pickAirport(page, modal, 'To', to);
  await datetimeField(modal, 'departure').getByRole('button').first().click();
  await modal.locator('#departure-partial-month').click();
  await page.getByRole('option', { name: 'June' }).click();
  const year = modal.getByPlaceholder('e.g. 2024');
  await year.pressSequentially('1998');
  // Correcting a digit must not reset the month.
  await year.press('Backspace');
  await year.press('7');
  await expect(year).toHaveValue('1997');
  await submitFlightForm(page, modal);

  const flight = await latestFlightFor(user.id, from.id, to.id);
  expect(flight.date).toBe('1997-06-01');
  expect(flight.datePrecision).toBe('month');
});

test('typing over parts of a date or time keeps the rest', async ({ page }) => {
  const { user } = await usersFactory.create();
  await preferencesFactory.set(user.id, {
    timeFormat: '12h',
    dateFormat: 'iso',
    flightTimeDisplay: 'airport',
  });
  const { airport: from } = await airportsFactory.getOrCreate(JFK);
  const { airport: to } = await airportsFactory.getOrCreate(LHR);
  // Leaves JFK at 9:30 PM.
  await flightsFactory.create({
    userId: user.id,
    date: '2024-01-15',
    fromId: from.id,
    toId: to.id,
    departure: '2024-01-16T02:30:00.000Z',
  });
  await login(page, user);

  const modal = await openEditFlightModal(page);
  const departure = datetimeField(modal, 'departure');
  await fillTimeField(departure, '08:45');
  const day = departure.locator('[data-segment="day"]');
  await day.focus();
  await day.press('Backspace');
  await day.press('Backspace');
  await day.pressSequentially('17');
  await expectDate(departure, '2024-01-17');
  await modal.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Flight updated successfully')).toBeVisible();

  const flight = await latestFlightFor(user.id, from.id, to.id);
  // 8:45 PM in New York.
  expect(isoInstant(flight.departure)).toBe('2024-01-18T01:45:00.000Z');
});
