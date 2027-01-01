import { expect, type Locator, type Page } from '@playwright/test';

/*
 * The dialog resizes shortly after every choice. A button that moves between
 * the press and the release gets no click, so press it until the next step
 * shows. It is disabled while an import runs, so nothing is imported twice.
 */
export const clickUntil = (button: Locator, nextStep: Locator) =>
  expect(async () => {
    if ((await nextStep.count()) > 0) return;
    await button.click({ timeout: 1_000 });
    await expect(nextStep).toBeAttached({ timeout: 1_000 });
  }).toPass({ timeout: 20_000 });

/** Opens Settings at the import page and chooses a file there. */
export const chooseFile = async (
  page: Page,
  name: string,
  contents: string,
) => {
  await page.locator('#settings-button').first().click();
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await page
    .locator('input[type="file"]')
    .setInputFiles({
      name,
      mimeType: 'text/plain',
      buffer: Buffer.from(contents),
    });
};

/** Imports a file through Settings, up to and including the result. */
export const importFile = async (page: Page, contents: string) => {
  // The first button with this name opens the page itself.
  const start = page
    .getByRole('button', { name: 'Import', exact: true })
    .nth(1);
  const confirmUsers = page.getByRole('button', { name: 'Continue Import' });
  const result = page.getByText('Import Complete');

  await chooseFile(page, 'flights.json', contents);
  await expect(start).toBeVisible();
  // An AirTrail file first asks which user each exported user is.
  if ('users' in JSON.parse(contents)) {
    await clickUntil(start, confirmUsers);
    await clickUntil(confirmUsers, result);
  } else {
    await clickUntil(start, result);
  }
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
