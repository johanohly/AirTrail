import { db } from '@test/db';
import { airportsFactory } from '@test/factories/airports';
import { flightsFactory } from '@test/factories/flights';
import { usersFactory } from '@test/factories/users';
import { JFK, LHR } from '@test/fixtures/airports';
import { login } from '@test/helpers/auth';
import { expect, test } from '@test/index';

test.describe('Edit Flight', () => {
  test('keeps the list position and edit focus after saving', async ({
    page,
  }) => {
    const { user } = await usersFactory.create();
    await login(page, user);

    const { airport: fromAirport } = await airportsFactory.getOrCreate({
      icao: 'EKCH',
      name: 'Copenhagen Airport',
      municipality: 'Copenhagen',
      lat: 55.618,
      lon: 12.656,
      country: 'DK',
      continent: 'EU',
      tz: 'Europe/Copenhagen',
      type: 'large_airport',
      iata: 'CPH',
    });
    const { airport: toAirport } = await airportsFactory.getOrCreate({
      icao: 'ESSA',
      name: 'Stockholm Arlanda Airport',
      municipality: 'Stockholm',
      lat: 59.652,
      lon: 17.919,
      country: 'SE',
      continent: 'EU',
      tz: 'Europe/Stockholm',
      type: 'large_airport',
      iata: 'ARN',
    });

    const flights = [];
    for (let day = 1; day <= 20; day += 1) {
      flights.push(
        await flightsFactory.create({
          userId: user.id,
          date: `2025-01-${String(day).padStart(2, '0')}`,
          fromId: fromAirport.id,
          toId: toAirport.id,
          departure: `2025-01-${String(day).padStart(2, '0')}T10:00:00.000Z`,
          arrival: `2025-01-${String(day).padStart(2, '0')}T11:15:00.000Z`,
          duration: 4500,
          flightNumber: `AT${String(day).padStart(3, '0')}`,
        }),
      );
    }
    await page.goto('/');
    await page.getByTestId('list-flights-button').click();

    const listModal = page
      .getByRole('dialog')
      .filter({ hasText: 'All Flights' });
    await expect(listModal).toBeVisible();
    await expect
      .poll(() =>
        listModal.evaluate(
          (element) => element.scrollHeight > element.clientHeight,
        ),
      )
      .toBe(true);

    // Only the rows near the viewport are rendered, so scroll to the oldest.
    await listModal.evaluate((element) =>
      element.scrollTo(0, element.scrollHeight),
    );
    const targetRow = listModal.locator(
      `#flight-list-row-${flights[0]!.flight.id}`,
    );
    await targetRow.scrollIntoViewIfNeeded();
    const editButton = targetRow.getByRole('button', {
      name: 'Edit flight',
    });
    await expect(editButton).toBeVisible();
    await expect
      .poll(() => listModal.evaluate((element) => element.scrollTop))
      .toBeGreaterThan(0);

    await editButton.click();
    const editModal = page
      .getByRole('dialog')
      .filter({ hasText: 'Edit flight' });
    await expect(editModal).toBeVisible();
    const scrollBeforeSave = await listModal.evaluate(
      (element) => element.scrollTop,
    );

    await editModal
      .getByRole('textbox', { name: 'Flight Number' })
      .fill('AT693');
    await editModal.getByRole('button', { name: 'Save' }).click();

    await expect(page.getByText('Flight updated successfully')).toBeVisible();
    await expect(editModal).not.toBeVisible();
    await expect(targetRow.getByText('AT693')).toBeVisible();
    await expect(editButton).toBeFocused();

    const scrollAfterSave = await listModal.evaluate(
      (element) => element.scrollTop,
    );
    expect(scrollAfterSave).toBe(scrollBeforeSave);

    await editButton.click();
    await expect(editModal).toBeVisible();
    await expect(
      editModal.getByRole('textbox', { name: 'Flight Number' }),
    ).toHaveValue('AT693');
  });

  test('keeps unsaved edits when the flight list refetches', async ({
    page,
  }) => {
    // Lets the test age the cached list past its stale time.
    await page.clock.install();
    const { user } = await usersFactory.create();
    const { airport: from } = await airportsFactory.getOrCreate(JFK);
    const { airport: to } = await airportsFactory.getOrCreate(LHR);
    const { flight } = await flightsFactory.create({
      userId: user.id,
      date: '2025-06-15',
      fromId: from.id,
      toId: to.id,
      flightNumber: 'AT100',
    });
    const { flight: other } = await flightsFactory.create({
      userId: user.id,
      date: '2025-06-16',
      fromId: to.id,
      toId: from.id,
    });
    await login(page, user);
    await page.goto('/');
    await page.getByTestId('list-flights-button').click();

    await page
      .locator(`#flight-list-row-${flight.id}`)
      .getByRole('button', { name: 'Edit flight' })
      .click();
    const editModal = page
      .getByRole('dialog')
      .filter({ hasText: 'Edit flight' });
    const flightNumber = editModal.getByRole('textbox', {
      name: 'Flight Number',
    });
    await expect(flightNumber).toHaveValue('AT100');
    await flightNumber.fill('AT200');

    // Another flight changes elsewhere, and the user comes back to the tab
    // after the list has gone stale, so it refetches.
    await db
      .updateTable('flight')
      .set({ flightNumber: 'AT300' })
      .where('id', '=', other.id)
      .execute();
    await page.clock.fastForward('10:00');
    const refetch = page.waitForResponse((response) =>
      response.url().includes('flight.list'),
    );
    await page.evaluate(() =>
      document.dispatchEvent(new Event('visibilitychange', { bubbles: true })),
    );
    await refetch;

    await expect(
      page.locator(`#flight-list-row-${other.id}`).getByText('AT300'),
    ).toBeVisible();
    await expect(flightNumber).toHaveValue('AT200');
  });

  test('keeps changes saved elsewhere since the list loaded', async ({
    page,
  }) => {
    const { user } = await usersFactory.create();
    const { airport: from } = await airportsFactory.getOrCreate(JFK);
    const { airport: to } = await airportsFactory.getOrCreate(LHR);
    const { flight } = await flightsFactory.create({
      userId: user.id,
      date: '2025-06-15',
      fromId: from.id,
      toId: to.id,
    });
    await login(page, user);
    await page.goto('/flights');
    const row = page.locator(`#flight-list-row-${flight.id}`);
    await expect(row).toBeVisible();

    // The same flight changes on another device while the list is open here.
    await db
      .updateTable('flight')
      .set({ aircraftReg: 'N12345' })
      .where('id', '=', flight.id)
      .execute();

    await row.getByRole('button', { name: 'Edit flight' }).click();
    const editModal = page
      .getByRole('dialog')
      .filter({ hasText: 'Edit flight' });
    await expect(
      editModal.getByRole('textbox', { name: 'Registration' }),
    ).toHaveValue('N12345');
    await editModal.getByRole('textbox', { name: 'Notes' }).fill('Window');
    await editModal.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Flight updated successfully')).toBeVisible();

    const saved = await db
      .selectFrom('flight')
      .select(['aircraftReg', 'note'])
      .where('id', '=', flight.id)
      .executeTakeFirstOrThrow();
    expect(saved).toEqual({ aircraftReg: 'N12345', note: 'Window' });
  });

  test('says when the flight was deleted elsewhere', async ({ page }) => {
    const { user } = await usersFactory.create();
    const { airport: from } = await airportsFactory.getOrCreate(JFK);
    const { airport: to } = await airportsFactory.getOrCreate(LHR);
    const { flight } = await flightsFactory.create({
      userId: user.id,
      date: '2025-06-15',
      fromId: from.id,
      toId: to.id,
    });
    await login(page, user);
    await page.goto('/flights');
    const row = page.locator(`#flight-list-row-${flight.id}`);
    await expect(row).toBeVisible();
    await db.deleteFrom('flight').where('id', '=', flight.id).execute();

    await row.getByRole('button', { name: 'Edit flight' }).click();
    await expect(page.getByText('This flight no longer exists')).toBeVisible();
    await expect(row).not.toBeVisible();
  });

  test.describe('on mobile', () => {
    test.use({ viewport: { width: 360, height: 800 } });

    test('shows saved values when reopened without reloading', async ({
      page,
    }) => {
      const { user } = await usersFactory.create();
      const { airport: from } = await airportsFactory.getOrCreate(JFK);
      const { airport: to } = await airportsFactory.getOrCreate(LHR);
      const { flight } = await flightsFactory.create({
        userId: user.id,
        date: '2025-06-15',
        fromId: from.id,
        toId: to.id,
      });
      await login(page, user);
      await page.goto('/flights');

      const row = page.locator(`#flight-list-row-${flight.id}`);
      await expect(row).toBeVisible();
      const editModal = page
        .getByRole('dialog')
        .filter({ hasText: 'Edit flight' });

      const editButton = row.getByRole('button', { name: 'Edit' });

      // A long press reveals the row's action buttons. Hold until they are
      // shown, since releasing early cancels the press.
      const openEditor = async () => {
        await row.click({ trial: true });
        const box = await row.boundingBox();
        if (!box) throw new Error('Flight row is not laid out');
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        await expect(editButton).toBeInViewport({ ratio: 1 });
        await page.mouse.up();
        await editButton.click();
        await expect(editModal).toBeVisible();
      };

      await openEditor();
      await editModal
        .getByRole('textbox', { name: 'Registration' })
        .fill('N12345');
      await editModal.getByRole('textbox', { name: 'Notes' }).fill('Window');
      await editModal.getByRole('button', { name: 'Save' }).click();
      await expect(page.getByText('Flight updated successfully')).toBeVisible();
      await expect(editModal).not.toBeVisible();
      await expect(editButton).not.toBeInViewport();

      await openEditor();
      await expect(
        editModal.getByRole('textbox', { name: 'Registration' }),
      ).toHaveValue('N12345');
      await expect(
        editModal.getByRole('textbox', { name: 'Notes' }),
      ).toHaveValue('Window');
    });
  });

  test('lists a flight stored with an impossible date and asks for a new one', async ({
    page,
  }) => {
    const { user } = await usersFactory.create();
    await login(page, user);
    const { airport: from } = await airportsFactory.getOrCreate(JFK);
    const { airport: to } = await airportsFactory.getOrCreate(LHR);
    const { flight } = await flightsFactory.create({
      userId: user.id,
      date: '2026-13-45',
      fromId: from.id,
      toId: to.id,
    });

    await page.goto('/flights');
    await page
      .locator(`#flight-list-row-${flight.id}`)
      .getByRole('button', { name: 'Edit flight' })
      .click();
    const editModal = page
      .getByRole('dialog')
      .filter({ hasText: 'Edit flight' });
    await editModal.getByRole('button', { name: 'Save' }).click();
    await expect(editModal.getByText('Select a departure date')).toBeVisible();
  });
});
