import { airportsFactory } from '@test/factories/airports';
import { flightsFactory } from '@test/factories/flights';
import { usersFactory } from '@test/factories/users';
import { JFK, LHR } from '@test/fixtures/airports';
import { login } from '@test/helpers/auth';
import { expect, test } from '@test/index';

test('draws flight arcs below the map controls', async ({ page }) => {
  const { user } = await usersFactory.create();
  const { airport: jfk } = await airportsFactory.getOrCreate(JFK);
  const { airport: lhr } = await airportsFactory.getOrCreate(LHR);
  await flightsFactory.create({
    userId: user.id,
    fromId: jfk.id,
    toId: lhr.id,
    date: '2024-03-01',
  });
  await login(page, user);
  await page.goto('/');

  const arcs = page.locator('.maplibregl-ctrl-top-left > :has(> canvas)');
  await expect(arcs).toHaveCSS('z-index', '-1');
});
