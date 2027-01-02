import { airportsFactory } from '@test/factories/airports';
import { preferencesFactory } from '@test/factories/preferences';
import { usersFactory } from '@test/factories/users';
import { JFK, LHR } from '@test/fixtures/airports';
import { login } from '@test/helpers/auth';
import { isoInstant, latestFlightFor } from '@test/helpers/flight-db';
import {
  openAddFlightModal,
  openEditFlightModal,
  pickAirport,
  readDateTime,
  setDateTime,
  submitFlightForm,
} from '@test/helpers/flight-form';
import { expect, test } from '@test/index';

/*
 * On 2024-03-10 the clocks in New York jump from 02:00 to 03:00, so 02:30
 * does not exist. It is read with the offset from before the change, and the
 * form then shows the moment it stored rather than the time typed. The
 * repeated hour in autumn is covered by the tests of `mergeTimeWithDate`.
 */
test('a departure in the hour skipped by daylight saving time round-trips', async ({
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
  await setDateTime(modal, 'departure', { date: '2024-03-10', time: '02:30' });
  await setDateTime(modal, 'arrival', { date: '2024-03-10', time: '14:00' });
  await submitFlightForm(page, modal);

  const flight = await latestFlightFor(user.id, from.id, to.id);
  expect(isoInstant(flight.departure)).toBe('2024-03-10T07:30:00.000Z');
  // The UK changes three weeks later, so this is still GMT.
  expect(isoInstant(flight.arrival)).toBe('2024-03-10T14:00:00.000Z');
  // Six and a half hours between the moments, not the clock times.
  expect(flight.duration).toBe(23_400);

  const editModal = await openEditFlightModal(page);
  expect(await readDateTime(editModal, 'departure')).toEqual({
    date: '2024-03-10',
    time: '03:30',
  });
});
