import { db } from '@test/db';
import { airportsFactory } from '@test/factories/airports';
import { flightsFactory } from '@test/factories/flights';
import { usersFactory } from '@test/factories/users';
import { JFK, LHR } from '@test/fixtures/airports';
import { expect, test } from '@test/index';

import { transformer } from '#lib/trpc/transformer.ts';

test.describe('Shared flight list', () => {
  test('keeps internal identifiers out of the signed-out page and public query', async ({
    page,
    request,
  }) => {
    const { user } = await usersFactory.create();
    const { airport: from } = await airportsFactory.getOrCreate(JFK);
    const { airport: to } = await airportsFactory.getOrCreate(LHR);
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
      })
      .execute();
    await db
      .insertInto('flightPassenger')
      .values({ id: id + 1, flightId: id, userId: user.id })
      .execute();
    const slug = crypto.randomUUID();
    await db
      .insertInto('publicShare')
      .values({
        slug,
        userId: user.id,
        showFlightNumbers: true,
        showFlightList: true,
      })
      .execute();
    await page.clock.install();
    await page.goto('/share/' + slug);
    const response = await request.get('/share/' + slug + '/__data.json');
    const query = await request.get('/api/trpc/share.public', {
      params: { input: JSON.stringify(transformer.input.serialize({ slug })) },
    });
    expect(query.ok()).toBe(true);
    for (const payload of [await response.text(), await query.text()]) {
      expect(payload).toContain('AT123');
      expect(payload).not.toContain(String(id));
      expect(payload).not.toContain(String(id + 1));
      expect(payload).not.toContain(user.id);
    }
    await page.getByRole('button', { name: 'Flight List' }).click();
    await expect(page.locator('#flight-list-row-1')).toContainText('AT123');

    await flightsFactory.create({
      userId: user.id,
      date: '2023-01-01',
      fromId: to.id,
      toId: from.id,
      flightNumber: 'AT456',
    });
    // Refocus after the query goes stale while the list is still open.
    await page.clock.fastForward('06:00');
    await page.evaluate(() =>
      window.dispatchEvent(new Event('visibilitychange')),
    );
    await expect(page.locator('#flight-list-row-1')).toContainText('AT456');
    await expect(page.locator('#flight-list-row-2')).toContainText('AT123');
  });

  test('scrolls through a long shared flight list', async ({ page }) => {
    const { user } = await usersFactory.create();
    const { airport: from } = await airportsFactory.getOrCreate(JFK);
    const { airport: to } = await airportsFactory.getOrCreate(LHR);
    for (let day = 1; day <= 60; day++) {
      await flightsFactory.create({
        userId: user.id,
        date: `2024-${day <= 31 ? '01' : '02'}-${String(((day - 1) % 31) + 1).padStart(2, '0')}`,
        fromId: from.id,
        toId: to.id,
      });
    }

    const slug = `e2e-${crypto.randomUUID()}`;
    await db
      .insertInto('publicShare')
      .values({ userId: user.id, slug, showFlightList: true })
      .execute();

    await page.goto(`/share/${slug}`);
    await page.getByRole('button', { name: 'Flight List' }).click();
    const list = page.getByRole('dialog').filter({ hasText: 'All Flights' });
    await expect(list).toBeVisible();

    const newest = list.locator('#flight-list-row-60');
    const oldest = list.locator('#flight-list-row-1');
    await expect(newest).toBeVisible();
    await expect(oldest).toHaveCount(0);

    await list.evaluate((element) => element.scrollTo(0, element.scrollHeight));
    await expect(oldest).toBeInViewport();
    await expect(newest).toHaveCount(0);
  });
});
