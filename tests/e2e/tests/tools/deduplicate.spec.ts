import { airportsFactory } from '@test/factories/airports';
import { flightsFactory } from '@test/factories/flights';
import { usersFactory } from '@test/factories/users';
import { JFK, LHR } from '@test/fixtures/airports';
import { login } from '@test/helpers/auth';
import { db, expect, test } from '@test/index';

test('removes only the selected copies', async ({ page }) => {
  const { user } = await usersFactory.create();
  const { airport: from } = await airportsFactory.getOrCreate(JFK);
  const { airport: to } = await airportsFactory.getOrCreate(LHR);
  const airline = await db
    .insertInto('airline')
    .values({ name: 'Fish & <b>Chips</b> Air' })
    .returning('id')
    .executeTakeFirstOrThrow();
  const create = async (
    date: string,
    flightNumber: string,
    note: string | null = null,
  ) => {
    const { flight } = await flightsFactory.create({
      userId: user.id,
      date,
      fromId: from.id,
      toId: to.id,
      flightNumber,
      note,
      airlineId: airline.id,
    });
    return flight.id;
  };

  const kept = [
    await create('2025-06-01', 'AT1', 'Window'),
    await create('2025-06-02', 'AT2', 'Window'),
    // Two flights on one day, not copies.
    await create('2025-06-03', 'AT3'),
    await create('2025-06-03', 'AT4'),
  ];
  const copies = [
    await create('2025-06-01', 'AT1'),
    await create('2025-06-02', 'AT2'),
  ];

  await login(page, user);
  await page.goto('/tools/deduplicate');
  const rows = page.locator('tbody tr');
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText('Fish & <b>Chips</b> Air');

  // The other copy moves up into the deleted one's place, but isn't selected.
  const deletedNumber = (await rows.first().innerText()).match(/AT\d/)![0];
  await rows.first().getByRole('checkbox').click();
  const deleteButton = page.getByRole('button', { name: 'Delete Flights' });
  await deleteButton.click();
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).not.toContainText(deletedNumber);
  await expect(rows.first().getByRole('checkbox')).not.toBeChecked();
  await expect(deleteButton).toBeDisabled();

  const stored = await db
    .selectFrom('flight')
    .innerJoin('flightPassenger', 'flightPassenger.flightId', 'flight.id')
    .select('flight.id')
    .where('flightPassenger.userId', '=', user.id)
    .execute();
  const ids = stored.map(({ id }) => id);
  expect(ids).toHaveLength(5);
  expect(ids).toEqual(expect.arrayContaining(kept));
  expect(copies.filter((id) => ids.includes(id))).toHaveLength(1);
});

test('can select a copy on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const { user } = await usersFactory.create();
  const { airport: from } = await airportsFactory.getOrCreate(JFK);
  const { airport: to } = await airportsFactory.getOrCreate(LHR);
  for (const note of ['Window', null]) {
    await flightsFactory.create({
      userId: user.id,
      date: '2025-06-01',
      fromId: from.id,
      toId: to.id,
      flightNumber: 'AT1',
      note,
    });
  }

  await login(page, user);
  await page.goto('/tools/deduplicate');
  const checkbox = page.locator('tbody tr').getByRole('checkbox');
  await checkbox.click();
  await expect(checkbox).toBeChecked();
});
