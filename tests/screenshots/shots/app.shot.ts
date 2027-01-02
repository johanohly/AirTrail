import {
  openAddFlightModal,
  pickAirport,
  setDateTime,
} from '../../e2e/helpers/flight-form';
import { expect, test } from '../support/shot';

test('hero', async ({ page, openAs, waitForMap, capture }) => {
  await page.setViewportSize({ width: 1280, height: 648 });
  await openAs('maya');
  await waitForMap();
  await capture('hero');
});

test('map-overview', async ({ openAs, waitForMap, capture }) => {
  await openAs('maya');
  await waitForMap();
  await capture('map-overview');
});

test('add-flight', async ({ page, openAs, waitForMap, capture }) => {
  // Room for the whole form plus the margin around the modal.
  await page.setViewportSize({ width: 1440, height: 1000 });
  await openAs('maya');
  await waitForMap();
  const dialog = await openAddFlightModal(page);
  await dialog.locator('input').first().fill('SK909');
  await pickAirport(page, dialog, 'From', {
    id: 0,
    icao: 'EKCH',
    iata: 'CPH',
    name: '',
  });
  await pickAirport(page, dialog, 'To', {
    id: 0,
    icao: 'KJFK',
    iata: 'JFK',
    name: '',
  });
  await setDateTime(dialog, 'departure', { date: '2026-07-02', time: '12:10' });
  await setDateTime(dialog, 'arrival', { date: '2026-07-02', time: '14:40' });
  await dialog.getByRole('button', { name: 'Window', exact: true }).click();
  await dialog.getByPlaceholder('e.g. 12A').fill('32A');
  await dialog.getByRole('button', { name: 'Class', exact: true }).click();
  await page.getByRole('option', { name: 'Economy', exact: true }).click();
  await dialog.getByRole('button', { name: 'Reason', exact: true }).click();
  await page.getByRole('option', { name: 'Leisure', exact: true }).click();
  await expect(
    dialog.getByRole('button', { name: 'Reason', exact: true }),
  ).toHaveText('Leisure');
  const airline = dialog.getByPlaceholder('Select airline');
  await airline.click();
  await airline.pressSequentially('SAS', { delay: 50 });
  await page.getByRole('option').filter({ hasText: 'SAS' }).first().click();
  await expect(airline).toHaveAttribute('aria-expanded', 'false');
  const aircraft = dialog.getByPlaceholder('Select aircraft');
  await aircraft.click();
  await aircraft.pressSequentially('A330-300', { delay: 50 });
  await page
    .getByRole('option')
    .filter({ hasText: 'A330-300' })
    .first()
    .click();
  await expect(aircraft).toHaveAttribute('aria-expanded', 'false');
  await dialog.getByLabel('Registration').fill('LN-RKH');
  await page.mouse.move(0, 0);
  await capture('add-flight', { dialog });
});

// Full-screen modals are captured with the whole viewport.
test('statistics', async ({ page, openAs, waitForMap, capture }) => {
  await openAs('maya');
  await waitForMap();
  await page.getByTestId('statistics-button').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await capture('statistics');
});

test('statistics-airport', async ({ page, openAs, capture }) => {
  // Tall enough for the runway compass and the runways below it.
  await page.setViewportSize({ width: 1440, height: 1200 });
  await openAs('maya', '/statistics');
  await page.getByRole('button', { name: /^All \d+ airports$/ }).click();
  const sheet = page.getByTestId('statistics-drill-down');
  await sheet.getByRole('button', { name: /CPH/ }).click();
  const airport = sheet.filter({ hasText: 'Runways' });
  await expect(
    airport.getByRole('img', { name: /^Runway directions/ }),
  ).toBeVisible();
  // The pointer would otherwise mark the row that is now below it.
  await page.mouse.move(0, 0);
  await capture('statistics-airport', { element: airport });
});

test('recap', async ({ page, openAs, waitForMap, capture }) => {
  await openAs('maya', '/recap?year=2025');
  // Drawn on a second map, which is gone once the picture is there.
  await expect(page.locator('.picture-card img')).toBeVisible({
    timeout: 30_000,
  });
  await waitForMap();
  // Without the passport that starts below the map.
  const map = page.getByRole('region', { name: '2025 on the map' });
  await capture('recap', { element: map });
});

test('passport', async ({ page, openAs, capture }) => {
  // The page turn runs on the clock, which stands still here.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openAs('maya', '/recap?year=2025&book=stamps');
  const book = page.locator('[data-book]');
  await expect(book.getByRole('img', { name: /^Stamps/ })).toHaveCount(2);
  await capture('passport', { element: book, padding: 40 });
});

test('visited-countries', async ({ openAs, capture, waitForMap }) => {
  await openAs('maya', '/visited-countries');
  await waitForMap();
  await capture('visited-countries');
});

// The public page, seen by someone who isn't logged in.
test('share-page', async ({ page, waitForMap, capture }) => {
  await page.goto('/share/maya-travels');
  await waitForMap();
  await capture('share-page');
});
