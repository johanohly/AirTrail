import { airportsFactory } from '@test/factories/airports';
import { usersFactory } from '@test/factories/users';
import { JFK, LHR } from '@test/fixtures/airports';
import { login } from '@test/helpers/auth';
import { latestFlightFor } from '@test/helpers/flight-db';
import {
  datetimeField,
  openAddFlightModal,
  pickAirport,
  submitFlightForm,
} from '@test/helpers/flight-form';
import { expect, test } from '@test/index';

test('typing a partial date keeps the month and the digits typed so far', async ({
  page,
}) => {
  const { user } = await usersFactory.create();
  const { airport: from } = await airportsFactory.getOrCreate(JFK);
  const { airport: to } = await airportsFactory.getOrCreate(LHR);
  await login(page, user);

  const modal = await openAddFlightModal(page);
  await pickAirport(page, modal, 'From', from);
  await pickAirport(page, modal, 'To', to);
  await datetimeField(modal, 'departure').getByRole('button').first().click();

  // The month before the year.
  const year = modal.getByPlaceholder('e.g. 2024');
  const month = modal.locator('#departure-partial-month');
  await month.click();
  await page.getByRole('option', { name: 'June' }).click();
  await expect(month).toHaveText('June');
  await year.pressSequentially('1998');
  await expect(year).toHaveValue('1998');

  // Correcting one digit.
  await year.press('Backspace');
  await expect(year).toHaveValue('199');
  await expect(month).toHaveText('June');
  await year.press('7');
  await expect(year).toHaveValue('1997');

  await submitFlightForm(page, modal);
  const flight = await latestFlightFor(user.id, from.id, to.id);
  expect(flight.date).toBe('1997-06-01');
  expect(flight.datePrecision).toBe('month');
});
