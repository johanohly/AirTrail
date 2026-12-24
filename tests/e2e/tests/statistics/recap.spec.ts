import { airportsFactory } from '@test/factories/airports';
import { flightsFactory } from '@test/factories/flights';
import { usersFactory } from '@test/factories/users';
import { JFK, LHR } from '@test/fixtures/airports';
import { login } from '@test/helpers/auth';
import { db, expect, test } from '@test/index';

const passenger = async () => {
  const { user } = await usersFactory.create();
  const { airport: from } = await airportsFactory.getOrCreate(JFK);
  const { airport: to } = await airportsFactory.getOrCreate(LHR);
  for (const date of ['2023-02-15', '2024-06-10', '2024-08-21']) {
    await flightsFactory.create({
      userId: user.id,
      date,
      fromId: from.id,
      toId: to.id,
    });
  }
  return user;
};

test('opens the selected year from statistics and replays only the signed-in passenger', async ({
  page,
}) => {
  const user = await passenger();
  await passenger();
  await login(page, user);
  await page.getByTestId('statistics-button').click();
  await expect(page.getByRole('link', { name: 'Your 2024' })).toBeVisible();
  await page
    .getByTestId('flights-per-year')
    .locator('.lc-tooltip-rect')
    .first()
    .click();
  await page.getByRole('link', { name: 'Your 2023' }).click();
  await expect(
    page.getByRole('heading', { name: '2023 in flights' }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: /February, 1 flight/ }),
  ).toBeVisible();
  const map = page.locator('.maplibregl-map');
  const expectMap = async () => {
    await expect(map.locator('.maplibregl-canvas')).toBeVisible();
    await expect(
      map.locator('.maplibregl-ctrl-top-left > :has(> canvas)'),
    ).toBeAttached();
    await expect(page.getByTitle('Whole year')).toBeVisible();
  };
  await page.getByRole('button', { name: /New airport/ }).click();
  await expectMap();
  await page.getByTitle('Whole year').click();
  await page.getByRole('button', { name: 'Year, 2023' }).click();
  await page.getByRole('option', { name: '2024' }).click();
  await page.getByRole('button', { name: 'Play the year' }).click();
  await expectMap();
  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(page.getByText('June', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByText('Play the year', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /August, 1 flight/ }).click();
  await expect(page.getByText('August', { exact: true })).toBeVisible();
  await expectMap();
});

test('saves post and story images without requesting tracks', async ({
  page,
}) => {
  await login(page, await passenger());
  await page.goto('/recap?year=2024&view=share');
  for (const [size, height] of [
    ['Post', 1350],
    ['Story', 1920],
  ] as const) {
    await page.getByRole('tab', { name: size }).click();
    const image = page.getByRole('img', { name: /Map of 2024, 2 flights/ });
    await expect(image).toHaveJSProperty('naturalHeight', height);
    await expect(image).toHaveJSProperty('naturalWidth', 1080);
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Save image' }).click();
    expect((await download).suggestedFilename()).toBe(
      `AirTrail-2024-${size.toLowerCase()}.png`,
    );
  }
  const requests = await page.evaluate(() =>
    performance.getEntriesByType('resource').map((e) => e.name),
  );
  expect(requests.filter((url) => url.includes('flightTrack.list'))).toEqual(
    [],
  );
});

test('shows the totals without WebGL and a way out of an empty year', async ({
  page,
}) => {
  await login(page, await passenger());
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
      value: function (type: string, ...args: unknown[]) {
        return type.startsWith('webgl')
          ? null
          : Reflect.apply(getContext, this, [type, ...args]);
      },
    });
  });
  await page.goto('/recap?year=2024');
  await expect(
    page.getByText('WebGL is needed to show the map.'),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Share' })).toHaveCount(0);
  await expect(page.getByText('airports', { exact: true })).toBeVisible();
  await page.goto('/recap?year=2022');
  await expect(page.getByText('No completed flights in 2022.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Year, 2022' })).toBeVisible();
});

test('keeps the personal recap off public statistics', async ({ page }) => {
  const user = await passenger();
  const slug = `e2e-${crypto.randomUUID()}`;
  await db
    .insertInto('publicShare')
    .values({ slug, userId: user.id, showStats: true })
    .execute();
  await page.goto(`/share/${slug}`);
  await page.getByRole('button', { name: 'Statistics' }).click();
  await expect(page.getByRole('heading', { name: 'Statistics' })).toBeVisible();
  await expect(page.locator('a[href*="recap"]')).toHaveCount(0);
});

test('keeps the replay usable with reduced motion and offline', async ({
  page,
  context,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await login(page, await passenger());
  await page.goto('/recap?year=2024');
  const stops = page
    .getByRole('group', { name: 'Airports on the map' })
    .getByRole('button');
  await stops.first().focus();
  await page.keyboard.press('ArrowRight');
  await expect(stops.nth(1)).toBeFocused();
  await context.setOffline(true);
  await expect(page.getByText('The map is offline.')).toBeVisible();
  await page.getByRole('button', { name: 'Play the year' }).click();
  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(page.getByText('June', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByText('Play the year', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Year, 2024' }).click();
  await page.getByRole('option', { name: '2023' }).click();
  await expect(
    page.getByRole('button', { name: /February, 1 flight/ }),
  ).toBeVisible();
});

test('withholds the download when the basemap tiles are blocked', async ({
  page,
  context,
}) => {
  await context.route(
    (url) => url.pathname === '/api/map-styles/airport/style.json',
    (route) =>
      route.fulfill({
        json: {
          version: 8,
          sources: {
            imagery: {
              type: 'raster',
              tiles: ['https://tiles.invalid/{z}/{x}/{y}.png'],
              attribution: 'Test imagery',
            },
          },
          layers: [{ id: 'imagery', type: 'raster', source: 'imagery' }],
        },
      }),
  );
  await context.route('https://tiles.invalid/**', (route) =>
    route.abort('blockedbyclient'),
  );
  await login(page, await passenger());
  await page.goto('/recap?year=2024&view=share');
  await expect(page.getByText(/Could not capture this map/)).toBeVisible({
    timeout: 20000,
  });
  await expect(page.getByRole('button', { name: 'Save image' })).toBeDisabled();
  await context.unroute('https://tiles.invalid/**');
  await context.route('https://tiles.invalid/**', (route) =>
    route.fulfill({ path: 'static/favicon.png' }),
  );
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('button', { name: 'Save image' })).toBeEnabled();
});

test('reports a missing style promptly and retries with an uncredited map', async ({
  page,
  context,
}) => {
  const style = (url: URL) =>
    url.pathname === '/api/map-styles/airport/style.json';
  await context.route(style, (route) => route.fulfill({ status: 404 }));
  await login(page, await passenger());
  await page.goto('/recap?year=2024&view=share');
  await expect(page.getByText(/Could not capture this map/)).toBeVisible({
    timeout: 8000,
  });
  await context.route(style, (route) =>
    route.fulfill({
      json: {
        version: 8,
        sources: {
          imagery: {
            type: 'raster',
            tiles: ['https://tiles.invalid/{z}/{x}/{y}.png'],
          },
        },
        layers: [{ id: 'imagery', type: 'raster', source: 'imagery' }],
      },
    }),
  );
  await context.route('https://tiles.invalid/**', (route) =>
    route.fulfill({ path: 'static/favicon.png' }),
  );
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('button', { name: 'Save image' })).toBeEnabled();
});
