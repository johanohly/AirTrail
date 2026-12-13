import { beforeEach, describe, expect, it, vi } from 'vitest';

import { processFR24File } from './fr24';

const { getAirportByIcao, getAirlineByCodes, getAircraftByIcao } = vi.hoisted(
  () => ({
    getAirportByIcao: vi.fn(async (icao: string) => ({
      id: icao,
      icao,
      tz: 'UTC',
    })),
    getAirlineByCodes: vi.fn(
      async (icao: string): Promise<{ id: string; icao: string } | null> => ({
        id: icao,
        icao,
      }),
    ),
    getAircraftByIcao: vi.fn(
      async (icao: string): Promise<{ id: string; icao: string } | null> => ({
        id: icao,
        icao,
      }),
    ),
  }),
);

vi.mock('$app/state', () => ({
  page: {
    data: {
      user: {
        id: 'user-1',
      },
    },
  },
}));

vi.mock('#lib/utils/data/airports/cache.ts', () => ({
  getAirportByIcao,
}));

vi.mock('#lib/utils/data/airlines.ts', () => ({
  getAirlineByCodes,
}));

vi.mock('#lib/utils/data/aircraft.ts', () => ({
  getAircraftByIcao,
}));

describe('processFR24File', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('imports month-only FR24 dates as month precision', async () => {
    const content = `Date,Flight number,From,To,Dep time,Arr time,Duration,Airline,Aircraft,Registration,Seat number,Seat type,Flight class,Flight reason,Note\n2006-02,,Dunedin / Momona (DUD/NZDN),Christchurch / Christchurch (CHC/NZCH),00:00:00,00:00:00,00:41:00,Air New Zealand (NZ/ANZ),ATR 72-200 (AT72),,,0,1,1,`;

    const result = await processFR24File(content, {
      filterOwner: false,
      airlineFromFlightNumber: true,
      importMode: 'personal',
    });

    expect(result.flights).toHaveLength(1);
    expect(result.flights[0]?.date).toBe('2006-02-01');
    expect(result.flights[0]?.datePrecision).toBe('month');
    expect(result.flights[0]?.departure).toBeNull();
    expect(result.flights[0]?.arrival).toBeNull();
  });

  it('imports year-only FR24 dates as year precision', async () => {
    const content = `Date,Flight number,From,To,Dep time,Arr time,Duration,Airline,Aircraft,Registration,Seat number,Seat type,Flight class,Flight reason,Note\n2006,,Dunedin / Momona (DUD/NZDN),Christchurch / Christchurch (CHC/NZCH),00:00:00,00:00:00,00:41:00,Air New Zealand (NZ/ANZ),ATR 72-200 (AT72),,,0,1,1,`;

    const result = await processFR24File(content, {
      filterOwner: false,
      airlineFromFlightNumber: true,
      importMode: 'personal',
    });

    expect(result.flights).toHaveLength(1);
    expect(result.flights[0]?.date).toBe('2006-01-01');
    expect(result.flights[0]?.datePrecision).toBe('year');
    expect(result.flights[0]?.departure).toBeNull();
    expect(result.flights[0]?.arrival).toBeNull();
  });

  it('skips month-only FR24 dates with invalid months', async () => {
    const content = `Date,Flight number,From,To,Dep time,Arr time,Duration,Airline,Aircraft,Registration,Seat number,Seat type,Flight class,Flight reason,Note\n2006-13,,Dunedin / Momona (DUD/NZDN),Christchurch / Christchurch (CHC/NZCH),00:00:00,00:00:00,00:41:00,Air New Zealand (NZ/ANZ),ATR 72-200 (AT72),,,0,1,1,`;

    const result = await processFR24File(content, {
      filterOwner: false,
      airlineFromFlightNumber: true,
      importMode: 'personal',
    });

    expect(result.flights).toHaveLength(0);
    expect(result.skippedRows).toBe(1);
  });

  it('skips day-precision FR24 dates that do not exist', async () => {
    const content = `Date,Flight number,From,To,Dep time,Arr time,Duration,Airline,Aircraft,Registration,Seat number,Seat type,Flight class,Flight reason,Note\n2006-02-30,,Dunedin / Momona (DUD/NZDN),Christchurch / Christchurch (CHC/NZCH),00:00:00,00:00:00,00:41:00,Air New Zealand (NZ/ANZ),ATR 72-200 (AT72),,,0,1,1,`;

    const result = await processFR24File(content, {
      filterOwner: false,
      airlineFromFlightNumber: true,
      importMode: 'personal',
    });

    expect(result.flights).toHaveLength(0);
    expect(result.skippedRows).toBe(1);
  });

  it('skips dateless rows but keeps valid rows', async () => {
    const content = `Date,Flight number,From,To,Dep time,Arr time,Duration,Airline,Aircraft,Registration,Seat number,Seat type,Flight class,Flight reason,Note
2006-02-01,,Dunedin / Momona (DUD/NZDN),Christchurch / Christchurch (CHC/NZCH),00:00:00,00:00:00,00:41:00,Air New Zealand (NZ/ANZ),ATR 72-200 (AT72),,,0,1,1,
,,Dunedin / Momona (DUD/NZDN),Christchurch / Christchurch (CHC/NZCH),00:00:00,00:00:00,00:41:00,Air New Zealand (NZ/ANZ),ATR 72-200 (AT72),,,0,1,1,`;

    const result = await processFR24File(content, {
      filterOwner: false,
      airlineFromFlightNumber: true,
      importMode: 'personal',
    });

    expect(result.flights).toHaveLength(1);
    expect(result.flights[0]?.date).toBe('2006-02-01');
    expect(result.skippedRows).toBe(1);
  });

  it('extracts ICAO from airports with digit-IATA placeholders like NA0', async () => {
    const content = `Date,Flight number,From,To,Dep time,Arr time,Duration,Airline,Aircraft,Registration,Seat number,Seat type,Flight class,Flight reason,Note\n2017-06-30,,Harle / Harle (NA0/EDXP),Wangerooge / Wangerooge (AGE/EDWG),09:00:00,09:10:00,00:10:00,Inselflieger (/LFH),Britten-Norman Islander (BN2P),D-ILFH,,1,1,1,`;

    const result = await processFR24File(content, {
      filterOwner: false,
      airlineFromFlightNumber: true,
      importMode: 'personal',
    });

    expect(result.flights).toHaveLength(1);
    expect(getAirportByIcao).toHaveBeenCalledWith('EDXP');
    expect(getAirportByIcao).toHaveBeenCalledWith('EDWG');
    expect(result.skippedRows).toBe(0);
  });

  it('extracts ICAO from airlines with empty IATA like (/LFH)', async () => {
    const content = `Date,Flight number,From,To,Dep time,Arr time,Duration,Airline,Aircraft,Registration,Seat number,Seat type,Flight class,Flight reason,Note\n2017-06-30,,Harle / Harle (NA0/EDXP),Wangerooge / Wangerooge (AGE/EDWG),09:00:00,09:10:00,00:10:00,Inselflieger (/LFH),Britten-Norman Islander (BN2P),D-ILFH,,1,1,1,`;

    const result = await processFR24File(content, {
      filterOwner: false,
      airlineFromFlightNumber: true,
      importMode: 'personal',
    });

    expect(result.flights).toHaveLength(1);
    expect(getAirlineByCodes).toHaveBeenCalledWith('LFH', null, 'Inselflieger');
  });

  it('derives the arrival from the duration when the arrival time is the 00:00:00 placeholder', async () => {
    const content = `Date,Flight number,From,To,Dep time,Arr time,Duration,Airline,Aircraft,Registration,Seat number,Seat type,Flight class,Flight reason,Note\n2015-03-10,SK537,Stockholm / Arlanda (ARN/ESSA),Copenhagen / Kastrup (CPH/EKCH),07:25:00,00:00:00,01:15:00,Scandinavian Airlines (SK/SAS),Boeing 737-800 (B738),,,1,1,1,`;

    const result = await processFR24File(content, {
      filterOwner: false,
      airlineFromFlightNumber: true,
      importMode: 'personal',
    });

    expect(result.flights).toHaveLength(1);
    expect(result.flights[0]?.departure).toBe('2015-03-10T07:25:00.000+00:00');
    expect(result.flights[0]?.arrival).toBe('2015-03-10T08:40:00.000+00:00');
    expect(result.flights[0]?.duration).toBe(4500);
  });

  it('keeps an explicit overnight arrival on the next day', async () => {
    const content = `Date,Flight number,From,To,Dep time,Arr time,Duration,Airline,Aircraft,Registration,Seat number,Seat type,Flight class,Flight reason,Note\n2015-03-10,SK537,Stockholm / Arlanda (ARN/ESSA),Copenhagen / Kastrup (CPH/EKCH),22:00:00,01:10:00,03:10:00,Scandinavian Airlines (SK/SAS),Boeing 737-800 (B738),,,1,1,1,`;

    const result = await processFR24File(content, {
      filterOwner: false,
      airlineFromFlightNumber: true,
      importMode: 'personal',
    });

    expect(result.flights).toHaveLength(1);
    expect(result.flights[0]?.departure).toBe('2015-03-10T22:00:00.000+00:00');
    expect(result.flights[0]?.arrival).toBe('2015-03-11T01:10:00.000+00:00');
  });

  it('leaves both times empty when neither is known', async () => {
    const content = `Date,Flight number,From,To,Dep time,Arr time,Duration,Airline,Aircraft,Registration,Seat number,Seat type,Flight class,Flight reason,Note\n2015-03-10,SK537,Stockholm / Arlanda (ARN/ESSA),Copenhagen / Kastrup (CPH/EKCH),00:00:00,00:00:00,01:15:00,Scandinavian Airlines (SK/SAS),Boeing 737-800 (B738),,,1,1,1,`;

    const result = await processFR24File(content, {
      filterOwner: false,
      airlineFromFlightNumber: true,
      importMode: 'personal',
    });

    expect(result.flights).toHaveLength(1);
    expect(result.flights[0]?.departure).toBeNull();
    expect(result.flights[0]?.arrival).toBeNull();
    expect(result.flights[0]?.duration).toBe(4500);
  });

  it('reports and applies mappings for defunct airline codes', async () => {
    const content = `Date,Flight number,From,To,Dep time,Arr time,Duration,Airline,Aircraft,Registration,Seat number,Seat type,Flight class,Flight reason,Note\n1999-07-15,NW687,Minneapolis (MSP/KMSP),Seattle (SEA/KSEA),10:00:00,11:30:00,03:30:00,Northwest Airlines (NW/NWA),Boeing 757-200 (B752),N687NW,12A,1,1,1,Issue 687 unknown airline test`;
    getAirlineByCodes.mockResolvedValueOnce(null);

    const unresolved = await processFR24File(content, {
      filterOwner: false,
      airlineFromFlightNumber: true,
      importMode: 'personal',
    });

    expect(unresolved.flights[0]?.airline).toBeNull();
    expect(unresolved.unknowns.airlines).toEqual({
      'Northwest Airlines (NW/NWA)': [0],
    });

    const northwest = {
      id: 687,
      name: 'Northwest Airlines',
      iata: 'NW',
      icao: 'NWA',
      sourceId: null,
      iconPath: null,
    };
    const resolved = await processFR24File(content, {
      filterOwner: false,
      airlineFromFlightNumber: true,
      importMode: 'personal',
      airlineMapping: { 'Northwest Airlines (NW/NWA)': northwest },
    });

    expect(resolved.flights[0]?.airline).toEqual(northwest);
    expect(resolved.unknowns.airlines).toEqual({});
  });

  it('matches airlines by both IATA and ICAO code', async () => {
    const content = `Date,Flight number,From,To,Dep time,Arr time,Duration,Airline,Aircraft,Registration,Seat number,Seat type,Flight class,Flight reason,Note\n2016-05-01,AB8565,Zurich (ZRH/LSZH),Berlin / Tegel (TXL/EDDT),07:00:00,08:25:00,01:25:00,Air Berlin (AB/BER),Airbus A320 (A320),,,1,1,2,`;
    getAirlineByCodes.mockResolvedValueOnce(null);

    const result = await processFR24File(content, {
      filterOwner: false,
      airlineFromFlightNumber: true,
      importMode: 'personal',
    });

    expect(getAirlineByCodes).toHaveBeenCalledWith('BER', 'AB', 'Air Berlin');
    expect(result.unknowns.airlines).toEqual({ 'Air Berlin (AB/BER)': [0] });
  });

  it('counts rows with unparseable airport cells as skipped', async () => {
    const content = `Date,Flight number,From,To,Dep time,Arr time,Duration,Airline,Aircraft,Registration,Seat number,Seat type,Flight class,Flight reason,Note
2006-02-01,,Dunedin / Momona (DUD/NZDN),Christchurch / Christchurch (CHC/NZCH),00:00:00,00:00:00,00:41:00,Air New Zealand (NZ/ANZ),ATR 72-200 (AT72),,,0,1,1,
2006-02-02,,Some Heliport,Christchurch / Christchurch (CHC/NZCH),00:00:00,00:00:00,00:41:00,Air New Zealand (NZ/ANZ),ATR 72-200 (AT72),,,0,1,1,`;

    const result = await processFR24File(content, {
      filterOwner: false,
      airlineFromFlightNumber: true,
      importMode: 'personal',
    });

    expect(result.flights).toHaveLength(1);
    expect(result.skippedRows).toBe(1);
  });

  it('reports and applies mappings for unknown aircraft codes', async () => {
    const content = `Date,Flight number,From,To,Dep time,Arr time,Duration,Airline,Aircraft,Registration,Seat number,Seat type,Flight class,Flight reason,Note\n2006-02-01,,Dunedin / Momona (DUD/NZDN),Christchurch / Christchurch (CHC/NZCH),00:00:00,00:00:00,00:41:00,Air New Zealand (NZ/ANZ),ATR 72-200 (AT72),,,0,1,1,`;
    getAircraftByIcao.mockResolvedValueOnce(null);

    const unresolved = await processFR24File(content, {
      filterOwner: false,
      airlineFromFlightNumber: true,
      importMode: 'personal',
    });

    expect(unresolved.flights[0]?.aircraft).toBeNull();
    expect(unresolved.unknowns.aircraft).toEqual({ AT72: [0] });

    const atr = { id: 72, name: 'ATR 72-200', icao: 'AT72', sourceId: null };
    const resolved = await processFR24File(content, {
      filterOwner: false,
      airlineFromFlightNumber: true,
      importMode: 'personal',
      aircraftMapping: { AT72: atr },
    });

    expect(resolved.flights[0]?.aircraft).toEqual(atr);
    expect(resolved.unknowns.aircraft).toEqual({});
  });
});
