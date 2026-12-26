import type { Locator } from '@playwright/test';
import { airportsFactory } from '@test/factories/airports';
import { usersFactory } from '@test/factories/users';
import { JFK, LHR } from '@test/fixtures/airports';
import { login } from '@test/helpers/auth';
import { fillDateField } from '@test/helpers/datetime';
import { latestFlightFor } from '@test/helpers/flight-db';
import {
  datetimeField,
  openAddFlightModal,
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
