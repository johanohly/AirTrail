import { airportsFactory } from '@test/factories/airports';
import { flightsFactory } from '@test/factories/flights';
import { usersFactory } from '@test/factories/users';
import { JFK, LHR } from '@test/fixtures/airports';
import { login } from '@test/helpers/auth';
import { db, expect, test } from '@test/index';

// The service worker would fetch the real tiles outside Playwright's routes.
test.use({ serviceWorkers: 'block' });

test.beforeEach(async ({ context }) => {
  await context.route('https://api.github.com/**', (route) =>
    route.fulfill({ json: [] }),
  );
  await context.route(
    (url) => url.pathname === '/api/map-styles/airport/style.json',
    (route) => {
      const url = new URL(route.request().url());
      const satellite = url.searchParams.get('basemap') === 'satellite';
      return route.fulfill({
        json: {
          version: 8,
          sources: {},
          layers: [
            {
              id: 'background',
              type: 'background',
              paint: { 'background-color': satellite ? '#146038' : '#f2e7d3' },
            },
          ],
        },
      });
    },
  );
});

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
  const map = page.locator('.map .maplibregl-map');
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

test('opens the picture card without drawing the post twice', async ({
  page,
}) => {
  await login(page, await passenger());
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto('/recap?year=2024');
  const card = page.getByRole('link', { name: /Your 2024 picture/ });
  await expect(card.locator('img')).toHaveJSProperty('naturalWidth', 1080);
  await expect(page.locator('.maplibregl-map')).toHaveCount(1);
  const styles: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/api/map-styles/')) styles.push(request.url());
  });
  const totals = (await page.locator('.numbers').boundingBox())!;
  const rows = (await page.locator('.rows').boundingBox())!;
  expect(rows.y).toBeGreaterThanOrEqual(totals.y + totals.height);
  expect((await card.boundingBox())!.y).toBeGreaterThanOrEqual(
    rows.y + rows.height,
  );
  await card.click();
  await expect(
    page.getByRole('heading', { name: 'Share image' }),
  ).toBeVisible();
  await expect(page.locator('img[data-ready]')).toHaveJSProperty(
    'naturalHeight',
    1350,
  );
  expect(styles).toEqual([]);
});

test('offers the picture only after playing the whole year', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await login(page, await passenger());
  await page.goto('/recap?year=2023');
  const play = page.getByRole('button', { name: 'Play the year' });
  const offer = page.getByRole('link', { name: 'Share your 2023' });
  await expect(page.locator('.picture-card img')).toBeVisible();
  await play.click();
  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(offer).toHaveCount(0);
  await page
    .getByRole('button', { name: 'Whole year', exact: true })
    .last()
    .click();
  await expect(offer).toHaveCount(0);
  await play.focus();
  await page.keyboard.press('Enter');
  await expect(offer.locator('img')).toBeVisible();
  await expect(play).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(offer).toHaveCount(0);
  await play.click();
  await expect(offer).toBeVisible();
  await page.getByTitle('Zoom in').click();
  await expect(offer).toHaveCount(0);
  await play.click();
  await expect(offer).toBeVisible();
  await offer.click();
  await expect(page.getByRole('button', { name: 'Save image' })).toBeEnabled();
});

test('flies the picture in after the replay and out again', async ({
  page,
}) => {
  await login(page, await passenger());
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/recap?year=2023');
  await expect(page.locator('.picture-card img')).toBeVisible();
  const play = page.getByRole('button', { name: 'Play the year' });
  await play.click();
  const offer = page.getByRole('link', { name: 'Share your 2023' });
  await expect(offer.locator('img')).toBeInViewport({ ratio: 0.95 });
  await expect(page.getByText('Your 2023 picture is ready')).toBeAttached();
  await page.getByRole('button', { name: 'Close picture' }).click();
  await expect(play).toBeFocused();
  await expect(offer).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
});

test('draws a failing picture once and shows the year instead', async ({
  page,
  context,
}) => {
  let styles = 0;
  await context.route(
    (url) => url.pathname === '/api/map-styles/airport/style.json',
    (route) => {
      styles += 1;
      return route.fulfill({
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
      });
    },
  );
  await context.route('https://tiles.invalid/**', (route) => route.abort());
  await login(page, await passenger());
  await page.goto('/recap?year=2024');
  const year = page.locator('.picture-card .year');
  await expect(year).toBeVisible();
  const drawn = styles;
  await page.getByTitle('Zoom in').click();
  await expect(page.locator('.map .maplibregl-map')).toHaveAttribute(
    'data-map-idle',
    'false',
  );
  await expect(page.locator('.map .maplibregl-map')).toHaveAttribute(
    'data-map-idle',
    'true',
  );
  await expect(year).toBeVisible();
  expect(styles).toBe(drawn);
});

test('changes projection and basemap only on the picture', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'airtrail:map:prefs',
      JSON.stringify({
        projection: 'globe',
        basemap: 'satellite',
      }),
    );
  });
  await login(page, await passenger());
  await page.goto('/recap?year=2024&view=share');
  const image = page.locator('img[data-ready]');
  const tab = (name: string) => page.getByRole('tab', { name, exact: true });
  const saved = () =>
    page.evaluate(() => localStorage.getItem('airtrail:map:prefs'));
  await expect(tab('Globe')).toHaveAttribute('aria-selected', 'true');
  await expect(tab('Satellite')).toHaveAttribute('aria-selected', 'true');
  const original = await saved();
  const pixels = () =>
    image.evaluate(async (img: HTMLImageElement) => {
      await img.decode();
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(img, 0, 0, 120, 150);
      return canvas.toDataURL();
    });
  const globe = await pixels();
  await tab('Flat').click();
  const flat = await pixels();
  expect(flat).not.toBe(globe);
  await tab('Map').click();
  expect(await pixels()).not.toBe(flat);
  await tab('Light').click();
  await tab('Story').click();
  await expect(image).toHaveJSProperty('naturalHeight', 1920);
  for (const name of ['Flat', 'Map', 'Light'])
    await expect(tab(name)).toHaveAttribute('aria-selected', 'true');
  expect(await saved()).toEqual(original);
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
  await page.getByRole('link', { name: /Your 2024 picture/ }).click();
  await expect(
    page.getByText('WebGL is needed to draw your map.'),
  ).toBeVisible();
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
  await page.getByRole('link', { name: /Your 2024 picture/ }).click();
  await expect(
    page.getByRole('heading', { name: 'Share image' }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Back to your year' }).click();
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
