import { airportsFactory } from '@test/factories/airports';
import { flightsFactory } from '@test/factories/flights';
import { usersFactory } from '@test/factories/users';
import { CDG, JFK, LHR } from '@test/fixtures/airports';
import { login } from '@test/helpers/auth';
import { expect, test } from '@test/index';

const passenger = async () => {
  const { user } = await usersFactory.create();
  const { airport: from } = await airportsFactory.getOrCreate(JFK);
  const { airport: to } = await airportsFactory.getOrCreate(LHR);
  for (const date of ['2024-06-10', '2024-08-21']) {
    await flightsFactory.create({
      userId: user.id,
      date,
      departure: `${date}T08:18:00Z`,
      arrival: `${date}T15:18:00Z`,
      fromId: from.id,
      toId: to.id,
      flightNumber: 'XY321',
      note: 'Private note',
      aircraftReg: 'G-ABCD',
    });
  }
  await flightsFactory.create({
    userId: user.id,
    date: '2023-01-01',
    datePrecision: 'year',
    fromId: from.id,
    toId: null,
  });
  return user;
};

test('opens a stamp, shares either page and returns focus to the cover', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await login(page, await passenger());
  await page.goto('/recap?year=2024&book=stamps');
  const stamp = page.getByRole('button', {
    name: /JFK, return visit. Show flights/,
  });
  await stamp.click();
  await expect(page.getByText('2 flights in 2024')).toBeVisible();
  await expect(page.getByText('JFK → LHR')).toHaveCount(2);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Share page' }).click();
  for (const [side, size, height] of [
    ['Page 2', 'Post', 1350],
    ['Page 3', 'Story', 1920],
  ] as const) {
    await page.getByRole('tab', { name: side }).click();
    await page.getByRole('tab', { name: size }).click();
    const image = page.locator('img[data-ready]');
    await expect(image).toHaveJSProperty('naturalHeight', height);
    await expect(image).toHaveJSProperty('naturalWidth', 1080);
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Save image' }).click();
    expect((await download).suggestedFilename()).toBe(
      `AirTrail-2024-${height === 1350 ? 'stamps' : 'countries'}-${size.toLowerCase()}.png`,
    );
  }
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Sky', exact: true }).click();
  await expect(page).toHaveURL(/book=sky/);
  await page.keyboard.press('Home');
  await expect(page).toHaveURL(/book=photo/);
  await page.keyboard.press('Escape');
  await expect(
    page.getByRole('button', { name: 'Open passport' }),
  ).toBeFocused();
  await expect(page).toHaveURL(/recap\?year=2024$/);
});

test('keeps the phone fold fixed, turns back at the left edge and restores scroll on Back', async ({
  page,
}) => {
  await login(page, await passenger());
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/recap?year=2024');
  const opener = page.getByRole('button', { name: 'Open your 2024 passport' });
  await opener.scrollIntoViewIfNeeded();
  const top = (await opener.boundingBox())!.y;
  const front = (await opener.locator('.front').boundingBox())!;
  const edge = (await opener.locator('.edge').first().boundingBox())!;
  expect(edge.x).toBeGreaterThan(front.x);
  expect(edge.x + edge.width).toBeGreaterThan(front.x + front.width);
  await opener.click();
  const stage = page.locator('[data-book]');
  await expect(stage).toHaveAttribute('data-turned', '1');
  const fold = async () => (await stage.boundingBox())!.x;
  await expect.poll(fold).toBe(22);
  const y = (await stage.boundingBox())!.y + 210;
  await page.mouse.move(318, y);
  await page.mouse.down();
  await page.mouse.move(65, y, { steps: 10 });
  await expect(stage).toHaveAttribute('data-busy', '');
  expect(await fold()).toBe(22);
  await page.mouse.up();
  await expect(stage.locator('.stamp')).toHaveCount(2);
  expect(await fold()).toBe(22);
  await page.mouse.click(10, y);
  await expect(stage).toHaveAttribute('data-turned', '1');
  await page.goBack();
  await expect(stage).toHaveCount(0);
  await expect(opener).toBeFocused();
  expect((await opener.boundingBox())!.y).toBeCloseTo(top, 0);
  await opener.click();
  await expect(stage).toHaveAttribute('data-turned', '1');
  await page.getByRole('button', { name: 'Countries', exact: true }).click();
  await expect(page).toHaveURL(/book=countries/);
  await page
    .getByRole('button', { name: 'Close passport', exact: true })
    .click();
  await expect(opener).toBeFocused();
});

test('opens and swipes without WebGL, omits Sky and resets when changing year', async ({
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
  await page.goto('/recap?year=2023&book=photo');
  const stage = page.locator('[data-book]');
  await expect(stage).toHaveAttribute('data-turned', '1');
  await expect(stage.getByRole('button', { name: 'Sky' })).toHaveCount(0);
  const box = (await stage.boundingBox())!;
  await page.mouse.move(box.x + box.width - 10, box.y + 180);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + 180, { steps: 6 });
  await page.mouse.up();
  await expect(stage.locator('.stamp')).toHaveCount(1);
  await page.getByRole('button', { name: 'Year, 2023' }).click();
  await page.getByRole('option', { name: '2024' }).click();
  await expect(stage).toHaveAttribute('data-turned', '0');
  await expect(
    page.getByRole('button', { name: 'Open passport' }),
  ).toBeVisible();
});

test('keeps the tab on its sheet when hovering, turning and returning', async ({
  page,
}) => {
  await login(page, await passenger());
  await page.goto('/recap?year=2024');
  const stage = page.locator('[data-book]');
  await page.getByRole('button', { name: 'Open passport' }).click();
  await expect(stage).toHaveAttribute('data-turned', '1');
  await stage.locator('.page.left canvas').waitFor();
  await stage.evaluate((e) => e.scrollIntoView({ block: 'center' }));
  const tab = stage.getByRole('button', { name: 'Stamps' });
  await expect(tab).toHaveCSS('opacity', '1');
  const left = async () => (await tab.boundingBox())!.x;
  await tab.hover();
  const x = await left();
  const box = (await stage.boundingBox())!;
  expect(x).toBeGreaterThan(box.x + box.width - 4);
  await page.mouse.move(box.x + box.width - 8, box.y + 215);
  await expect(tab).toHaveCSS('opacity', '0');
  expect(await left()).toBeGreaterThan(box.x + box.width - 4);
  await page.mouse.move(box.x + box.width / 2, box.y + 215);
  await expect(tab).toHaveCSS('opacity', '1');
  await tab.click();
  await expect(stage.locator('.stamp')).toHaveCount(2);
  expect(await left()).toBeLessThan(box.x);
  await page.keyboard.press('ArrowLeft');
  await expect(tab).toHaveCSS('opacity', '1');
  expect(await left()).toBeGreaterThan(box.x + box.width - 4);
});

test('draws each spread, reuses the book renderer and releases it on navigation', async ({
  page,
}) => {
  await login(page, await passenger());
  await page.addInitScript(() => {
    const contexts = new Set<WebGL2RenderingContext>();
    const getContext = HTMLCanvasElement.prototype.getContext;
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
      value: function (type: string, ...args: unknown[]) {
        const context = Reflect.apply(getContext, this, [type, ...args]);
        if (type === 'webgl2' && context && !this.matches('.maplibregl-canvas'))
          contexts.add(context);
        return context;
      },
    });
    Object.defineProperty(window, 'madeContexts', {
      get: () => contexts.size,
    });
    Object.defineProperty(window, 'liveBookContexts', {
      get: () => [...contexts].filter((gl) => !gl.isContextLost()).length,
    });
  });
  const live = () =>
    page.evaluate(() => Reflect.get(window, 'liveBookContexts'));
  await page.goto('/recap?year=2024');
  const stage = page.locator('[data-book]');
  const open = page.getByRole('button', { name: 'Open passport' });
  await open.scrollIntoViewIfNeeded();
  expect(await live()).toBe(0);
  const drawn = async () => {
    await expect(stage.locator('.aloft')).toHaveCount(0);
    const canvases = stage.locator('.page canvas');
    await expect(canvases).toHaveCount(2);
    return canvases.evaluateAll((pages: HTMLCanvasElement[]) =>
      pages.map((canvas) => {
        const ctx = canvas.getContext('2d')!;
        const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
        let ink = 0;
        for (let i = 0; i < data.length; i += 16)
          if (data[i]! < 170 && data[i + 3]! > 200) ink++;
        return ink;
      }),
    );
  };
  await open.click();
  await expect(stage).toHaveAttribute('data-turned', '1');
  await expect.poll(live).toBe(1);
  const photo = await drawn();
  expect(Math.min(...photo)).toBeGreaterThan(100);
  await stage.getByRole('button', { name: 'Stamps' }).click();
  await expect(stage.locator('.stamp')).toHaveCount(2);
  const stamps = await drawn();
  expect(Math.min(...stamps)).toBeGreaterThan(100);
  expect(stamps).not.toEqual(photo);
  await stage.locator('.stamp').first().click();
  await expect(page.getByText('2 flights in 2024')).toBeVisible();
  await page.keyboard.press('Escape');
  await stage.getByRole('button', { name: 'Sky' }).click();
  await expect(page).toHaveURL(/book=sky/);
  const sky = await drawn();
  expect(Math.min(...sky)).toBeGreaterThan(100);
  expect(sky).not.toEqual(stamps);
  await page
    .getByRole('button', { name: 'Close passport', exact: true })
    .click();
  await expect(open).toBeFocused();
  // Every opening uses the same renderer, so the map never runs out of room.
  const made = await page.evaluate(() => Reflect.get(window, 'madeContexts'));
  await open.click();
  await expect.poll(live).toBe(1);
  expect(await page.evaluate(() => Reflect.get(window, 'madeContexts'))).toBe(
    made,
  );
  await expect(stage).toHaveAttribute('data-turned', '1');
  expect(await drawn()).toEqual(photo);
  await page.getByRole('link', { name: 'Back to statistics' }).click();
  await expect(page).toHaveURL(/\/statistics/);
  await expect.poll(live).toBe(0);
});

test('fits a full year in six lines of code on the photo page', async ({
  page,
}) => {
  const { user } = await usersFactory.create();
  const { airport: jfk } = await airportsFactory.getOrCreate(JFK);
  const { airport: lhr } = await airportsFactory.getOrCreate(LHR);
  for (let i = 0; i < 55; i++) {
    const [from, to] = i % 2 ? [lhr, jfk] : [jfk, lhr];
    const date = new Date(Date.UTC(2024, 0, 2 + i * 6))
      .toISOString()
      .slice(0, 10);
    await flightsFactory.create({
      userId: user.id,
      date,
      fromId: from.id,
      toId: to.id,
    });
  }
  // The pages are pictures, so their drawings are read on the way there.
  await page.addInitScript(() => {
    const drawings: string[] = [];
    Reflect.set(window, 'drawings', drawings);
    window.Blob = class extends Blob {
      constructor(parts?: BlobPart[], options?: BlobPropertyBag) {
        super(parts, options);
        if (options?.type?.startsWith('image/svg'))
          drawings.push(String(parts![0]));
      }
    };
  });
  await login(page, user);
  await page.goto('/recap?year=2024&book=photo');
  const photo = () =>
    page.evaluate(
      () =>
        (Reflect.get(window, 'drawings') as string[]).find((d) =>
          d.includes('PHOTO PAGE'),
        ) ?? '',
    );
  await expect.poll(photo).toContain('Every flight in order.');
  expect((await photo()).match(/textLength/g)).toHaveLength(6);
});

test('closes once on a phone, however often Close is pressed', async ({
  page,
}) => {
  await login(page, await passenger());
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/statistics');
  await page.goto('/recap?year=2024');
  await page.getByRole('button', { name: 'Open your 2024 passport' }).click();
  const stage = page.locator('[data-book]');
  await expect(stage).toHaveAttribute('data-turned', '1');
  await page
    .getByRole('button', { name: 'Close passport', exact: true })
    .evaluate((close: HTMLElement) => {
      close.click();
      close.click();
    });
  await expect(stage).toHaveCount(0);
  // Another step back in the history would show up a moment later.
  await page.waitForTimeout(500);
  await expect(page).toHaveURL(/\/recap\?year=2024$/);
});

test('keeps the focus in the book and returns it to the cover', async ({
  page,
}) => {
  await login(page, await passenger());
  await page.goto('/recap?year=2024');
  const open = page.getByRole('button', { name: 'Open passport' });
  const stage = page.locator('[data-book]');
  await open.click();
  await expect(stage).toHaveAttribute('data-turned', '1');
  await page.getByRole('button', { name: 'Close the passport' }).last().focus();
  await page.keyboard.press('Enter');
  await expect(open).toBeFocused();

  await open.click();
  await expect(stage).toHaveAttribute('data-turned', '1');
  await stage.getByRole('button', { name: 'Stamps' }).click();
  // The stamp goes away with its page, and the keys must still work.
  await stage.locator('.stamp').first().focus();
  await page.keyboard.press('ArrowRight');
  await expect(stage).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(stage).toHaveAttribute('data-turned', '2');
  // Closed before the page has landed.
  await page.keyboard.press('Escape');
  await expect(open).toBeFocused();
});

test('lets go of a page when the button is released outside the book', async ({
  page,
}) => {
  await login(page, await passenger());
  await page.goto('/recap?year=2024&book=photo');
  const stage = page.locator('[data-book]');
  await expect(stage).toHaveAttribute('data-turned', '1');
  await expect(stage.locator('.page.left canvas')).toBeVisible();
  await stage.evaluate((e) => e.scrollIntoView({ block: 'center' }));
  const box = (await stage.boundingBox())!;
  const x = box.x + box.width * 0.7;
  await page.mouse.move(x, box.y + 200);
  await page.mouse.down();
  await page.mouse.move(x, box.y - 40, { steps: 3 });
  await page.mouse.up();
  await page.mouse.move(x, box.y + 200);
  await page.mouse.move(x - 120, box.y + 200, { steps: 4 });
  await expect(stage).not.toHaveAttribute('data-busy');
});

test('fills the width of a phone on its side and turns back upright', async ({
  page,
}) => {
  await login(page, await passenger());
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto('/recap?year=2024&book=photo');
  const stage = page.locator('[data-book]');
  await expect(stage).toHaveAttribute('data-turned', '1');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const box = (await stage.boundingBox())!;
  expect(box.width).toBeGreaterThan(680);
  expect(box.height).toBeGreaterThan(390);
  await expect(stage).toHaveCSS('touch-action', 'pan-y pinch-zoom');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(stage).toHaveAttribute('data-turned', '1');
  expect((await stage.boundingBox())!.width).toBeLessThan(390);
});

test('redraws an open book when the flights change elsewhere', async ({
  page,
}) => {
  const user = await passenger();
  await page.clock.install();
  await login(page, user);
  await page.goto('/recap?year=2024&book=stamps');
  const stage = page.locator('[data-book]');
  await expect(stage.locator('.stamp')).toHaveCount(2);
  const { airport: from } = await airportsFactory.getOrCreate(LHR);
  const { airport: to } = await airportsFactory.getOrCreate(CDG);
  await flightsFactory.create({
    userId: user.id,
    date: '2024-10-02',
    fromId: from.id,
    toId: to.id,
  });
  // Coming back to the tab after a while fetches the flights again.
  await page.clock.fastForward('10:00');
  const fetched = page.waitForResponse(/flight\.list/);
  await page.evaluate(() =>
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true })),
  );
  await fetched;
  await expect(stage.locator('.stamp')).toHaveCount(3);
  await expect(stage).toHaveAttribute('data-turned', '2');
  await expect(page).toHaveURL(/book=stamps/);
  await stage.getByRole('button', { name: /CDG, new. Show flights/ }).click();
  await expect(page.getByText('1 flight in 2024')).toBeVisible();
});
