import { usersFactory } from '@test/factories/users';
import { login } from '@test/helpers/auth';
import { chooseFiles, importFile } from '@test/helpers/import';
import { db, expect, test } from '@test/index';

const FILE = JSON.stringify({
  content: [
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
  ],
});

/*
 * Stands in for every importer of another service's export: local times become
 * UTC, codes become airports and airlines, and nothing is imported twice.
 */
test('a Lufthansa connection is imported once, with its times in UTC', async ({
  page,
}) => {
  const { user } = await usersFactory.create();
  const expectImportedOnce = async () => {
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
      },
      {
        origin: 'FRA',
        destination: 'VIE',
        airline: 'OS',
        departure: null,
        arrival: '2024-05-12T12:10:00.000Z',
      },
    ]);
  };
  await login(page, user);
  await importFile(page, FILE);
  await expectImportedOnce();

  await login(page, user);
  await chooseFiles(page, { name: 'trips.json', contents: FILE });
  await expect(page.getByText('Nothing new here')).toBeVisible();
  await expectImportedOnce();
});
