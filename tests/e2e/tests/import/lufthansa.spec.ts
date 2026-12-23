import { usersFactory } from '@test/factories/users';
import { login } from '@test/helpers/auth';
import { db, expect, test } from '@test/index';

test('imports a Lufthansa connection only once and keeps the stop times empty', async ({
  page,
}) => {
  const { user } = await usersFactory.create();
  await login(page, user);
  const content = [
    {
      departure: {
        airportCode: 'AMS',
        localDate: '12.05.2024',
        localTime: '09:20',
      },
      arrival: {
        airportCode: 'VIE',
        localDate: '12.05.2024',
        localTime: '14:10',
      },
      meta: {
        airportCodes: ['FRA'],
        operatingCarriers: ['LH', 'OS'],
        numberOfStops: 1,
        directFlight: false,
        meansOfTransport: 'AIR',
      },
    },
  ];
  for (let attempt = 0; attempt < 2; attempt++) {
    await page.goto('/');
    await page.locator('#settings-button').first().click();
    await page.getByRole('button', { name: 'Import', exact: true }).click();
    await page.locator('label[for="milesandmore"]').click();
    await page.getByRole('button', { name: 'Next' }).click();
    await page.locator('#file').setInputFiles({
      name: 'trips.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ content })),
    });
    await page.getByRole('button', { name: 'Next' }).click();
    await page
      .getByRole('button', { name: 'Import', exact: true })
      .last()
      .click();
    await expect(page.getByText('Import Complete')).toBeVisible();
    const rows = await db
      .selectFrom('flight')
      .innerJoin('flightPassenger', 'flightPassenger.flightId', 'flight.id')
      .innerJoin('airport as origin', 'origin.id', 'flight.fromId')
      .innerJoin('airport as destination', 'destination.id', 'flight.toId')
      .leftJoin('airline', 'airline.id', 'flight.airlineId')
      .where('flightPassenger.userId', '=', user.id)
      .select([
        'origin.iata as origin',
        'destination.iata as destination',
        'airline.iata as airline',
        'departure',
        'arrival',
        'flightNumber',
      ])
      .orderBy('origin.iata')
      .execute();
    expect(rows).toEqual([
      {
        origin: 'AMS',
        destination: 'FRA',
        airline: 'LH',
        departure: '2024-05-12T07:20:00.000Z',
        arrival: null,
        flightNumber: null,
      },
      {
        origin: 'FRA',
        destination: 'VIE',
        airline: 'OS',
        departure: null,
        arrival: '2024-05-12T12:10:00.000Z',
        flightNumber: null,
      },
    ]);
  }
});
