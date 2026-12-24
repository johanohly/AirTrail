import { airportsFactory } from '@test/factories/airports';
import { flightsFactory } from '@test/factories/flights';
import { usersFactory } from '@test/factories/users';
import { JFK } from '@test/fixtures/airports';
import { login } from '@test/helpers/auth';
import { expect, test } from '@test/index';
import { PNG } from 'pngjs';

test.use({ serviceWorkers: 'block' });

test('keeps the map visible above and below the routes on a phone', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { user } = await usersFactory.create();
  const { airport: jfk } = await airportsFactory.getOrCreate(JFK);
  const { airport: hnd } = await airportsFactory.getOrCreate({
    icao: 'RJTT',
    iata: 'HND',
    name: 'Tokyo Haneda Airport',
    lat: 35.55,
    lon: 139.78,
    country: 'JP',
    continent: 'AS',
    tz: 'Asia/Tokyo',
    type: 'large_airport',
  });
  await flightsFactory.create({
    userId: user.id,
    fromId: jfk.id,
    toId: hnd.id,
    date: '2024-03-01',
  });
  const tile = new PNG({ width: 256, height: 256 });
  tile.data.fill(Buffer.from([40, 100, 160, 255]));
  const body = PNG.sync.write(tile);
  await page.route('**/test-tiles/**', (route) =>
    route.fulfill({ contentType: 'image/png', body }),
  );
  await page.route(/\/api\/map-styles\/airport\/style\.json/, (route) =>
    route.fulfill({
      json: {
        version: 8,
        sources: {
          test: {
            type: 'raster',
            tiles: [
              new URL('/test-tiles/', route.request().url()).href +
                '{z}/{x}/{y}',
            ],
            tileSize: 256,
          },
        },
        layers: [{ id: 'test', type: 'raster', source: 'test' }],
      },
    }),
  );
  await login(page, user);
  await page.goto('/');
  const map = page.locator('.maplibregl-map[data-map-idle="true"]');
  await expect(map).toBeVisible();
  await expect
    .poll(async () => {
      const image = PNG.sync.read(await map.screenshot());
      return [45, image.height - 100].map((y) => {
        const start = (y * image.width + 240) * 4;
        return [...image.data.subarray(start, start + 3)];
      });
    })
    .toEqual([
      [40, 100, 160],
      [40, 100, 160],
    ]);
});
