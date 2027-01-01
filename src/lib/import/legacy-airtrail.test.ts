import { describe, expect, it, vi } from 'vitest';

import { processLegacyAirTrailData } from './legacy-airtrail';

import { getAircraftByIcao } from '#lib/utils/data/aircraft.ts';

vi.mock('$app/state', () => ({
  page: { data: { user: { id: 'local-user', username: 'john' } } },
}));

vi.mock('#lib/utils/data/airports/cache.ts', () => ({
  getAirportByIcao: vi.fn(async (icao: string) => ({ id: 1, icao })),
}));

vi.mock('#lib/utils/data/airlines.ts', () => ({
  getAirlineByIcao: vi.fn(async (icao: string) => ({ id: 2, icao })),
}));

vi.mock('#lib/utils/data/aircraft.ts', () => ({
  getAircraftByIcao: vi.fn(async (icao: string) => ({ id: 3, icao })),
}));

const options = {
  filterOwner: false,
  airlineFromFlightNumber: false,
  importMode: 'personal' as const,
};

const data = {
  users: [{ id: 'old-user', username: 'john', displayName: 'John' }],
  flights: [
    {
      date: '2023-03-02',
      from: { code: 'EKCH' },
      to: { code: 'EGLL' },
      departure: null,
      arrival: null,
      duration: null,
      airline: 'SAS',
      flightNumber: 'SK501',
      aircraft: 'A20N',
      aircraftReg: null,
      flightReason: 'business',
      note: null,
      seats: [
        {
          userId: 'old-user',
          guestName: null,
          seat: 'window',
          seatNumber: '12A',
          seatClass: 'economy',
        },
      ],
    },
  ],
} satisfies Parameters<typeof processLegacyAirTrailData>[0];

describe('processLegacyAirTrailData', () => {
  it('moves the flight reason onto the passengers', async () => {
    const { flights } = await processLegacyAirTrailData(data, options);

    expect(flights[0]).not.toHaveProperty('flightReason');
    expect(flights[0]?.passengers).toEqual([
      expect.objectContaining({
        userId: 'local-user',
        flightReason: 'business',
      }),
    ]);
  });

  it('reports and applies mappings for unknown aircraft codes', async () => {
    vi.mocked(getAircraftByIcao).mockResolvedValueOnce(null);

    const unresolved = await processLegacyAirTrailData(data, options);
    expect(unresolved.flights[0]?.aircraft).toBeNull();
    expect(unresolved.unknowns.aircraft).toEqual({ A20N: [0] });

    const mapped = { id: 7, name: 'Mapped', icao: null, sourceId: null };
    const resolved = await processLegacyAirTrailData(data, {
      ...options,
      aircraftMapping: { A20N: mapped },
    });
    expect(resolved.flights[0]?.aircraft).toEqual(mapped);
    expect(resolved.unknowns.aircraft).toEqual({});
  });
});
