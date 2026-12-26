import type { APIRequestContext } from '@playwright/test';
import { airportsFactory } from '@test/factories/airports';
import { flightsFactory } from '@test/factories/flights';
import { usersFactory } from '@test/factories/users';
import { JFK, LHR } from '@test/fixtures/airports';
import { db, expect, test } from '@test/index';
import type { Insertable } from 'kysely';

import type { DB } from '#lib/db/schema.d.ts';
import { hashSha256 } from '#lib/server/utils/hash.ts';
import { transformer } from '#lib/trpc/transformer.ts';

const createShare = async (
  userId: string,
  values: Partial<Insertable<DB['publicShare']>>,
) => {
  const slug = crypto.randomUUID();
  await db
    .insertInto('publicShare')
    .values({ slug, userId, ...values })
    .execute();
  return slug;
};

const queryShare = (request: APIRequestContext, slug: string) =>
  request.get('/api/trpc/share.public', {
    params: { input: JSON.stringify(transformer.input.serialize({ slug })) },
  });

test('a signed-out visitor sees the flights but nothing internal', async ({
  page,
  request,
}) => {
  const { user } = await usersFactory.create();
  const { airport: from } = await airportsFactory.getOrCreate(JFK);
  const { airport: to } = await airportsFactory.getOrCreate(LHR);
  // Ids long enough that they can't turn up in the payload by chance.
  const id = 1_000_000_000 + Math.floor(Math.random() * 900_000_000);
  await db
    .insertInto('flight')
    .values({
      id,
      date: '2024-01-01',
      fromId: from.id,
      toId: to.id,
      sortKey: id + 0.5,
      flightNumber: 'AT123',
      note: 'Private note',
    })
    .execute();
  await db
    .insertInto('flightPassenger')
    .values({ id: id + 1, flightId: id, userId: user.id })
    .execute();
  const slug = await createShare(user.id, {
    showFlightNumbers: true,
    showFlightList: true,
    showStats: true,
  });

  const responses = [
    await request.get(`/share/${slug}/__data.json`),
    await queryShare(request, slug),
  ];
  for (const response of responses) {
    const payload = await response.text();
    expect(payload).toContain('AT123');
    for (const internal of [
      String(id),
      String(id + 1),
      user.id,
      user.username,
      'Private note',
    ])
      expect(payload).not.toContain(internal);
  }

  await page.goto(`/share/${slug}`);
  await page.getByRole('button', { name: 'Flight List' }).click();
  await expect(page.locator('#flight-list-row-1')).toContainText('AT123');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Statistics' }).click();
  await expect(page.getByRole('heading', { name: 'Statistics' })).toBeVisible();
  // The recap belongs to the owner.
  await expect(page.locator('a[href*="recap"]')).toHaveCount(0);
  // An airport lists its flights, without the owner's runways and gates.
  await page.getByRole('button', { name: /LHR/ }).first().click();
  const sheet = page.getByTestId('statistics-drill-down');
  await expect(sheet.getByRole('heading', { name: 'Airports' })).toBeVisible();
});

test('a share stops at its flight selection and its expiry', async ({
  request,
}) => {
  const { user } = await usersFactory.create();
  const { airport: from } = await airportsFactory.getOrCreate(JFK);
  const { airport: to } = await airportsFactory.getOrCreate(LHR);
  for (const date of ['2024-03-01', '2099-03-01']) {
    await flightsFactory.create({
      userId: user.id,
      date,
      fromId: from.id,
      toId: to.id,
    });
  }

  for (const [flightSelection, shown, hidden] of [
    ['past', '2024-03-01', '2099-03-01'],
    ['upcoming', '2099-03-01', '2024-03-01'],
  ] as const) {
    const slug = await createShare(user.id, { flightSelection });
    const payload = await (await queryShare(request, slug)).text();
    expect(payload).toContain(shown);
    expect(payload).not.toContain(hidden);
  }

  const expired = await createShare(user.id, {
    expiresAt: new Date(Date.now() - 60_000),
  });
  const response = await queryShare(request, expired);
  expect(response.status()).toBe(404);
  expect(await response.text()).not.toContain('2024-03-01');
});

test('a share made over the API with only dates stays within them', async ({
  request,
}) => {
  const { user } = await usersFactory.create();
  const { airport: from } = await airportsFactory.getOrCreate(JFK);
  const { airport: to } = await airportsFactory.getOrCreate(LHR);
  for (const date of ['2023-06-01', '2024-06-01', '2025-06-01']) {
    await flightsFactory.create({
      userId: user.id,
      date,
      fromId: from.id,
      toId: to.id,
    });
  }
  const key = `key_${crypto.randomUUID()}`;
  await db
    .insertInto('apiKey')
    .values({
      name: 'e2e',
      userId: user.id,
      key: hashSha256(key),
      scopes: ['shares.write'],
    })
    .execute();

  // Without a flight selection, the dates must not be ignored.
  const created = await request.post('/api/v1/shares', {
    headers: { Authorization: `Bearer ${key}` },
    data: { dateFrom: '2024-01-01', dateTo: '2024-12-31' },
  });
  expect(created.status()).toBe(201);
  const { data } = await created.json();
  // The database decides what a new share shows.
  expect(data).toMatchObject({
    expiresAt: null,
    showMap: true,
    showStats: false,
    showFlightList: false,
    showFlightNumbers: true,
    showAirlines: true,
    showAircraft: false,
    showTimes: false,
    showTracks: false,
    showDates: true,
    showSeat: false,
  });

  const payload = await (await queryShare(request, data.slug)).text();
  expect(payload).toContain('2024-06-01');
  expect(payload).not.toContain('2023-06-01');
  expect(payload).not.toContain('2025-06-01');
});
