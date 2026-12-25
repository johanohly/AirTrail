import { stringify } from 'devalue';

import { airportsFactory } from '@test/factories/airports';
import { flightsFactory } from '@test/factories/flights';
import { usersFactory } from '@test/factories/users';
import { JFK, LHR } from '@test/fixtures/airports';
import { signIn } from '@test/helpers/auth';
import { db, expect, test } from '@test/index';

const createFlight = async (userId: string) => {
  const { airport: from } = await airportsFactory.getOrCreate(JFK);
  const { airport: to } = await airportsFactory.getOrCreate(LHR);
  const { flight } = await flightsFactory.create({
    userId,
    date: '2024-01-15',
    fromId: from.id,
    toId: to.id,
  });
  return flight.id;
};

const setRole = (userId: string, roleId: string) =>
  db.updateTable('user').set({ roleId }).where('id', '=', userId).execute();

test('a user cannot change what belongs to someone else', async ({ page }) => {
  const { user } = await usersFactory.create();
  const { user: other } = await usersFactory.create();
  await setRole(user.id, 'role-user');
  const flightId = await createFlight(other.id);
  await signIn(page, user);

  const remove = await page.request.post('/api/trpc/flight.delete?batch=1', {
    data: { 0: stringify(flightId) },
  });
  expect(remove.status()).toBe(404);
  const avatar = await page.request.delete(`/api/users/${other.id}/avatar`);
  expect(avatar.status()).toBe(403);

  const kept = await db
    .selectFrom('flight')
    .select('id')
    .where('id', '=', flightId)
    .executeTakeFirst();
  expect(kept).toEqual({ id: flightId });
});

test('a read-only role cannot change its own flights', async ({ page }) => {
  const { user } = await usersFactory.create();
  const roleId = `role-read-${user.id}`;
  await db
    .insertInto('accessRole')
    .values({ id: roleId, name: `Read only ${user.id}` })
    .execute();
  await db
    .insertInto('accessRolePermission')
    .values({ roleId, permission: 'flight.read.own' })
    .execute();
  await setRole(user.id, roleId);
  const flightId = await createFlight(user.id);
  await signIn(page, user);

  await page.goto('/tools/fill-times');
  await expect(page.getByText('Forbidden')).toBeVisible();
  await expect(page.getByRole('table')).toHaveCount(0);
  const fill = await page.request.post(
    '/api/trpc/flightTrack.fillTimes?batch=1',
    { data: { 0: stringify([flightId]) } },
  );
  expect(fill.status()).toBe(403);
  const remove = await page.request.post('/api/trpc/flight.delete?batch=1', {
    data: { 0: stringify(flightId) },
  });
  expect(remove.status()).toBe(404);
});
