import { db } from '@test/db';
import { airportsFactory } from '@test/factories/airports';
import { flightsFactory } from '@test/factories/flights';
import { usersFactory } from '@test/factories/users';
import { JFK, LHR } from '@test/fixtures/airports';
import { login, signIn } from '@test/helpers/auth';
import { expect, test } from '@test/index';

test.describe('Edit Flight', () => {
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
    await signIn(page, user);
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

    // A save that can't reach the server says so and can be tried again.
    await page.route('**/api/flight/save/form', (route) => route.abort(), {
      times: 1,
    });
    await editModal.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Failed to save')).toBeVisible();
    // The toast covers the button and stays while the pointer is on it.
    await editModal.getByRole('button', { name: 'Save' }).press('Enter');
    await expect(page.getByText('Flight updated successfully')).toBeVisible();

    const saved = await db
      .selectFrom('flight')
      .select(['aircraftReg', 'note'])
      .where('id', '=', flight.id)
      .executeTakeFirstOrThrow();
    expect(saved).toEqual({ aircraftReg: 'N12345', note: 'Window' });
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
      await signIn(page, user);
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
});
