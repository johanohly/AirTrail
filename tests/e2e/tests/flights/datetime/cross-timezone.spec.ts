import { airportsFactory } from '@test/factories/airports';
import { flightsFactory } from '@test/factories/flights';
import { preferencesFactory } from '@test/factories/preferences';
import { usersFactory } from '@test/factories/users';
import { JFK, LHR } from '@test/fixtures/airports';
import { login } from '@test/helpers/auth';
import { isoInstant, latestFlightFor } from '@test/helpers/flight-db';
import {
  datetimeField,
  openAddFlightModal,
  openEditFlightModal,
  pickAirport,
  readDateTime,
  setDateTime,
  submitFlightForm,
} from '@test/helpers/flight-form';
import { expect, test } from '@test/index';

// A browser zone that is neither airport's nor UTC, so a time read in the
// wrong zone never matches by chance.
test.use({ timezoneId: 'Europe/Stockholm' });

test('a new flight stores the local times of its airports', async ({
  page,
}) => {
  const { user } = await usersFactory.create();
  await preferencesFactory.set(user.id, {
    timeFormat: '24h',
    dateFormat: 'iso',
    flightTimeDisplay: 'airport',
  });
  const { airport: from } = await airportsFactory.getOrCreate(JFK);
  const { airport: to } = await airportsFactory.getOrCreate(LHR);
  await login(page, user);

  const modal = await openAddFlightModal(page);
  await pickAirport(page, modal, 'From', from);
  await pickAirport(page, modal, 'To', to);
  await setDateTime(modal, 'departure', { date: '2024-01-15', time: '22:30' });
  await setDateTime(modal, 'arrival', { date: '2024-01-16', time: '10:00' });
  await submitFlightForm(page, modal);

  const flight = await latestFlightFor(user.id, from.id, to.id);
  // JFK is on EST in January (UTC-5): 22:30 there is 03:30 UTC the next day.
  expect(isoInstant(flight.departure)).toBe('2024-01-16T03:30:00.000Z');
  // LHR is on GMT in January.
  expect(isoInstant(flight.arrival)).toBe('2024-01-16T10:00:00.000Z');
  // `date` is the day at the departure airport.
  expect(flight.date).toBe('2024-01-15');

  await page.getByTestId('list-flights-button').click();
  await expect(page.getByTestId('flight-time-departure')).toContainText(
    'Jan 15, 22:30',
  );
});

test('editing with 12h time and UTC display keeps the flight at its time', async ({
  page,
}) => {
  const { user } = await usersFactory.create();
  await preferencesFactory.set(user.id, {
    timeFormat: '12h',
    dateFormat: 'iso',
    flightTimeDisplay: 'utc',
  });
  const { airport: from } = await airportsFactory.getOrCreate(JFK);
  const { airport: to } = await airportsFactory.getOrCreate(LHR);
  // Leaves JFK at 22:30 on the 15th, local time.
  await flightsFactory.create({
    userId: user.id,
    date: '2024-01-15',
    fromId: from.id,
    toId: to.id,
    departure: '2024-01-16T03:30:00.000Z',
    arrival: '2024-01-16T10:00:00.000Z',
  });
  await login(page, user);

  const modal = await openEditFlightModal(page);
  expect(await readDateTime(modal, 'departure')).toEqual({
    date: '2024-01-16',
    time: '03:30',
  });

  await setDateTime(modal, 'departure', { date: '2024-01-17' });
  const minute = datetimeField(modal, 'departure').locator(
    '[data-segment="minute"]',
  );
  await minute.focus();
  await minute.press('Backspace');
  await minute.press('Backspace');
  await minute.pressSequentially('45');
  await setDateTime(modal, 'arrival', { date: '2024-01-17', time: '1:15 pm' });
  await modal.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Flight updated successfully')).toBeVisible();

  const flight = await latestFlightFor(user.id, from.id, to.id);
  expect(isoInstant(flight.departure)).toBe('2024-01-17T03:45:00.000Z');
  expect(isoInstant(flight.arrival)).toBe('2024-01-17T13:15:00.000Z');
  expect(flight.date).toBe('2024-01-16');
});
