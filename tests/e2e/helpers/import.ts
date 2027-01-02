import { expect, type Page } from '@playwright/test';

type File = { name: string; contents: string };

/** Opens Settings at the import page and chooses files there. */
export const chooseFiles = async (page: Page, ...files: File[]) => {
  await page.locator('#settings-button').first().click();
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await page.locator('input[type="file"]').setInputFiles(
    files.map(({ name, contents }) => ({
      name,
      mimeType: 'text/plain',
      buffer: Buffer.from(contents),
    })),
  );
};

/** The button that starts the import, once the file has been checked. */
export const importButton = (page: Page) =>
  page.getByRole('button', { name: /^(Import|Complete) [\d,]+ flights?$/ });

/** Imports a file with new flights through Settings, until it is done. */
export const importFile = async (page: Page, contents: string) => {
  await chooseFiles(page, { name: 'flights', contents });
  await importButton(page).click();
  await expect(
    page.getByRole('button', { name: 'See your map' }),
  ).toBeVisible();
};

/** A flight as an AirTrail export writes it, flown by `exported-user`. */
export const exportedFlight = (
  from: string,
  to: string,
  values: Record<string, unknown>,
) => ({
  departure: null,
  arrival: null,
  duration: null,
  flightNumber: null,
  aircraftReg: null,
  note: null,
  airline: null,
  aircraft: null,
  from: { code: from },
  to: { code: to },
  passengers: [
    {
      userId: 'exported-user',
      guestName: null,
      seat: null,
      seatNumber: null,
      seatClass: null,
      flightReason: null,
    },
  ],
  ...values,
});
