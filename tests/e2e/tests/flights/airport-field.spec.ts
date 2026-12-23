import { airportsFactory } from '@test/factories/airports';
import { flightsFactory } from '@test/factories/flights';
import { usersFactory } from '@test/factories/users';
import { JFK, LHR } from '@test/fixtures/airports';
import { login } from '@test/helpers/auth';
import { db, expect, test } from '@test/index';

test('shows the saved airport of a custom field', async ({ page }) => {
  const { user } = await usersFactory.create();
  const { airport: from } = await airportsFactory.getOrCreate(JFK);
  const { airport: to } = await airportsFactory.getOrCreate(LHR);
  const { flight } = await flightsFactory.create({
    userId: user.id,
    date: '2025-06-15',
    fromId: from.id,
    toId: to.id,
  });
  // Field definitions are shared by every user, so each run gets its own.
  const key = `diverted_${Math.random().toString(36).slice(2, 10)}`;
  const { id: fieldId } = await db
    .insertInto('customFieldDefinition')
    .values({
      entityType: 'flight',
      key,
      label: key,
      fieldType: 'airport',
      updatedAt: new Date(),
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  await db
    .insertInto('customFieldValue')
    .values({
      fieldId,
      entityType: 'flight',
      entityId: String(flight.id),
      value: JSON.stringify(to.id),
      updatedAt: new Date(),
    })
    .execute();

  await login(page, user);
  await page.goto('/flights');
  await page
    .locator(`#flight-list-row-${flight.id}`)
    .getByRole('button', { name: 'Edit flight' })
    .click();
  await page
    .getByRole('button', { name: 'Custom Fields', exact: true })
    .click();
  await expect(
    page
      .locator('div')
      .filter({ hasText: key })
      .filter({ has: page.getByRole('combobox') })
      .last()
      .getByRole('combobox'),
  ).toHaveValue(to.name);
});
