import { expect, test } from '../support/shot';

const COLUMNS =
  'Date,Airline,Flight,From,To,Dep Terminal,Dep Gate,Arr Terminal,Arr Gate,Canceled,Diverted To,Gate Departure (Scheduled),Gate Departure (Actual),Take off (Scheduled),Take off (Actual),Landing (Scheduled),Landing (Actual),Gate Arrival (Scheduled),Gate Arrival (Actual),Aircraft Type Name,Tail Number,PNR,Seat,Seat Type,Cabin Class,Flight Reason,Notes'.split(
    ',',
  );
const PLACES = ['LHR', 'JFK', 'NRT', 'FCO', 'LIS', 'DXB', 'ARN', 'KEF'];

/** A made-up Flighty export: from Copenhagen and back, over ten years. */
const flightyExport = () => {
  const rows = Array.from({ length: 96 }, (_, index) => {
    // Berlin Tempelhof closed in 2008, and AirTrail doesn't know it.
    const place = index < 4 ? 'THF' : PLACES[index % PLACES.length]!;
    const isReturn = index % 2 === 1;
    const month = String((index % 12) + 1).padStart(2, '0');
    const day = `${2007 + Math.floor(index / 10)}-${month}-14`;
    const values: Record<string, string> = {
      Date: day,
      Airline: 'SAS',
      Flight: String(500 + index),
      From: isReturn ? place : 'CPH',
      To: isReturn ? 'CPH' : place,
      'Gate Departure (Scheduled)': `${day}T08:00`,
      'Gate Arrival (Scheduled)': `${day}T21:00`,
      'Aircraft Type Name': 'Airbus A320neo',
    };
    return COLUMNS.map((column) => values[column] ?? '');
  });
  return [COLUMNS, ...rows].map((row) => row.join(',')).join('\n');
};

test('import-start', async ({ openAs, openSettings, capture }) => {
  await openAs('maya');
  const dialog = await openSettings('Import');
  await expect(dialog.getByText('Drop your files here')).toBeVisible();
  await capture('import-start', { dialog });
});

test('import-review', async ({ page, openAs, openSettings, capture }) => {
  // The whole screen is taller than the default viewport.
  await page.setViewportSize({ width: 1440, height: 1340 });
  await openAs('maya');
  const dialog = await openSettings('Import');
  await dialog.locator('input[type="file"]').setInputFiles({
    name: 'FlightyExport.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(flightyExport()),
  });
  await expect(dialog.getByText('Which airport is THF?')).toBeVisible();
  await expect(
    dialog.getByRole('button', { name: /^Import \d+ flights$/ }),
  ).toBeVisible();
  // The page moved up under the pointer, which now marks another tab.
  await page.mouse.move(0, 0);
  // The credits come with the map, and its tiles and routes just after them.
  await expect(dialog.getByText('OpenStreetMap')).toBeVisible();
  await page.waitForTimeout(2_500);
  await capture('import-review', { dialog });
});
