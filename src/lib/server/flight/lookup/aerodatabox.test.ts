import { addDays, format, subDays } from 'date-fns';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { getAircraftFromReg, getFlightRoute } from './aerodatabox';

const {
  getAircraftByIcao,
  getAircraftByLooseName,
  getAirportByIcao,
  getAirlineByIcao,
  getAirlineByIata,
  getConfig,
  checkRequest,
} = vi.hoisted(() => ({
  getAircraftByIcao: vi.fn(),
  getAircraftByLooseName: vi.fn(),
  getAirportByIcao: vi.fn(),
  getAirlineByIcao: vi.fn(),
  getAirlineByIata: vi.fn(),
  getConfig: vi.fn(async () => ({
    integrations: {
      aeroDataBoxKey: 'test-api-key',
      aeroDataBoxEndpoint: 'rapidapi' as 'rapidapi' | 'direct',
    },
  })),
  checkRequest: vi.fn(),
}));

vi.mock('#lib/server/utils/aircraft.ts', () => ({
  getAircraftByIcao,
  getAircraftByLooseName,
}));

vi.mock('#lib/server/utils/airport.ts', () => ({
  getAirportByIcao,
}));

vi.mock('#lib/server/utils/airline.ts', () => ({
  getAirlineByIcao,
  getAirlineByIata,
}));

vi.mock('#lib/server/utils/config.ts', () => ({
  appConfig: { get: getConfig },
}));

vi.mock('#lib/utils/ratelimiter.ts', () => ({
  RequestRateLimiter: class {
    checkRequest = checkRequest;
  },
}));

describe('getAircraftFromReg', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getAircraftByIcao.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('prefers the precise model code over the generic ICAO code', async () => {
    const aircraft = { id: 'aircraft-b773', icao: 'B773' };
    getAircraftByIcao.mockResolvedValueOnce(aircraft);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ model: 'B773', icaoCode: 'B777' })),
    );

    await expect(getAircraftFromReg('B-16712')).resolves.toBe(aircraft);
    expect(getAircraftByIcao).toHaveBeenCalledTimes(1);
    expect(getAircraftByIcao).toHaveBeenCalledWith('B773');
  });

  it('falls back to the generic ICAO code when the model is unknown', async () => {
    const aircraft = { id: 'aircraft-b777', icao: 'B777' };
    getAircraftByIcao
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(aircraft);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ model: 'B773', icaoCode: 'B777' })),
    );

    await expect(getAircraftFromReg('B-16712')).resolves.toBe(aircraft);
    expect(getAircraftByIcao).toHaveBeenNthCalledWith(1, 'B773');
    expect(getAircraftByIcao).toHaveBeenNthCalledWith(2, 'B777');
  });

  it('uses the model when the response has no generic ICAO code', async () => {
    const aircraft = { id: 'aircraft-a359', icao: 'A359' };
    getAircraftByIcao.mockResolvedValueOnce(aircraft);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ model: 'A359' })),
    );

    await expect(getAircraftFromReg('D-AIXD')).resolves.toBe(aircraft);
    expect(getAircraftByIcao).toHaveBeenCalledWith('A359');
  });

  it('returns null when neither aircraft code resolves', async () => {
    getAircraftByIcao.mockResolvedValue(null);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({ model: 'UNKNOWN', icaoCode: 'GENERIC' }),
      ),
    );

    await expect(getAircraftFromReg('UNKNOWN')).resolves.toBeNull();
    expect(getAircraftByIcao).toHaveBeenNthCalledWith(1, 'UNKNOWN');
    expect(getAircraftByIcao).toHaveBeenNthCalledWith(2, 'GENERIC');
  });

  it('returns null without a lookup when the response has no codes', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({})),
    );

    await expect(getAircraftFromReg('UNKNOWN')).resolves.toBeNull();
    expect(getAircraftByIcao).not.toHaveBeenCalled();
  });
});

describe('endpoint selection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getConfig.mockResolvedValue({
      integrations: {
        aeroDataBoxKey: 'test-api-key',
        aeroDataBoxEndpoint: 'rapidapi',
      },
    });
    getAirportByIcao.mockResolvedValue({
      id: 1,
      icao: 'EKCH',
      iata: 'CPH',
      lat: 0,
      lon: 0,
      tz: 'UTC',
      name: 'EKCH',
      municipality: null,
      type: 'large_airport',
      continent: 'EU',
      country: 'DK',
      custom: false,
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('getAircraftFromReg uses the RapidAPI gateway by default', async () => {
    const fetchMock = vi.fn(async () => Response.json({}));
    vi.stubGlobal('fetch', fetchMock);

    await getAircraftFromReg('D-AIXD');

    expect(fetchMock).toHaveBeenCalledWith(
      'https://aerodatabox.p.rapidapi.com/aircrafts/reg/D-AIXD',
      { headers: { 'x-rapidapi-key': 'test-api-key' } },
    );
  });

  it('getAircraftFromReg uses the Direct gateway when configured', async () => {
    getConfig.mockResolvedValue({
      integrations: {
        aeroDataBoxKey: 'test-api-key',
        aeroDataBoxEndpoint: 'direct',
      },
    });
    const fetchMock = vi.fn(async () => Response.json({}));
    vi.stubGlobal('fetch', fetchMock);

    await getAircraftFromReg('D-AIXD');

    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.aerodatabox.com/aircrafts/reg/D-AIXD',
      { headers: { 'X-Api-Key': 'test-api-key' } },
    );
  });

  it('getFlightRoute asks for the nearest date when no date is given', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) =>
      Response.json([]),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(getFlightRoute('SK728')).rejects.toThrow(
      'No matching flights found',
    );

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(
      'https://aerodatabox.p.rapidapi.com/flights/number/SK728?dateLocalRole=Both&withAircraftImage=false&withLocation=false',
    );
    expect(init).toEqual({ headers: { 'x-rapidapi-key': 'test-api-key' } });
  });

  it('getFlightRoute uses the Direct gateway and single-date URL when a date is given', async () => {
    getConfig.mockResolvedValue({
      integrations: {
        aeroDataBoxKey: 'test-api-key',
        aeroDataBoxEndpoint: 'direct',
      },
    });
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) =>
      Response.json([]),
    );
    vi.stubGlobal('fetch', fetchMock);

    const date = subDays(new Date(), 10);

    await expect(getFlightRoute('SK728', { date })).rejects.toThrow(
      'No matching flights found',
    );

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(
      `https://api.aerodatabox.com/flights/number/SK728/${format(date, 'yyyy-MM-dd')}?dateLocalRole=Both&withAircraftImage=false&withLocation=false`,
    );
    expect(init).toEqual({ headers: { 'X-Api-Key': 'test-api-key' } });
  });
});

describe('refused requests', () => {
  const mockFetch = (body: string, status: number) => {
    const fetchMock = vi.fn(
      async (_url: string, _init?: RequestInit) =>
        new Response(body, { status }),
    );
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    getConfig.mockResolvedValue({
      integrations: {
        aeroDataBoxKey: 'test-api-key',
        aeroDataBoxEndpoint: 'direct',
      },
    });
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each([
    ['past', subDays(new Date(), 400)],
    ['future', addDays(new Date(), 400)],
  ])('leaves a date far in the %s to AeroDataBox', async (_when, date) => {
    const fetchMock = mockFetch('[]', 200);

    await expect(getFlightRoute('SK728', { date })).rejects.toMatchObject({
      kind: 'not_found',
    });
    expect(fetchMock.mock.calls[0]![0]).toContain(
      `/SK728/${format(date, 'yyyy-MM-dd')}?`,
    );
  });

  it('refuses an invalid date without a request', async () => {
    const fetchMock = mockFetch('[]', 200);

    await expect(
      getFlightRoute('SK728', { date: new Date(NaN) }),
    ).rejects.toMatchObject({ kind: 'invalid_date' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    [
      180,
      "Specified date-time '27.11.2025 00:00' must not be earlier than 180 day(s) ago. Please consider upgrading your plan.",
    ],
    [
      180,
      "Specified date-time '15.05.2028 00:00' must not be later than 180 day(s) ahead. Please consider upgrading your plan.",
    ],
    [
      365,
      "Specified date-time '27.11.2025 00:00' must not be earlier than 365 day(s) ago. There are no flights or flight-derived data available on this date.",
    ],
  ])('names the limit of %i days from "%s"', async (days, message) => {
    mockFetch(JSON.stringify({ message }), 400);

    await expect(getFlightRoute('SK728')).rejects.toMatchObject({
      kind: 'invalid_date',
      message: `Date must be within ${days} days of today`,
    });
  });

  it('passes on any other reason AeroDataBox gives', async () => {
    mockFetch('{"message":"This date is not in your plan."}', 400);

    await expect(getFlightRoute('SK728')).rejects.toMatchObject({
      kind: 'provider_error',
      message: 'AeroDataBox: This date is not in your plan.',
    });
  });

  it.each([
    [401, 'AeroDataBox rejected the API key'],
    [403, 'AeroDataBox rejected the API key'],
    [429, 'AeroDataBox request limit reached, try again later'],
  ])('explains HTTP %i', async (status, message) => {
    mockFetch('{"message":"upstream wording"}', status);

    await expect(getFlightRoute('SK728')).rejects.toMatchObject({
      kind: 'provider_error',
      message,
    });
  });

  it.each([
    ['an unreadable 400', '<html>', 400],
    ['a 400 without a message', '{}', 400],
    ['a server error', '{"message":"internal detail"}', 500],
  ])('keeps the general error for %s', async (_case, body, status) => {
    mockFetch(body, status);

    await expect(getFlightRoute('SK728')).rejects.toThrow(
      /^Failed to fetch flight data$/,
    );
  });

  it('finds no aircraft when its lookup is refused', async () => {
    mockFetch('{"message":"Invalid registration"}', 400);

    await expect(getAircraftFromReg('SE-ROX')).resolves.toBeNull();
  });
});

describe('getFlightRoute movement times', () => {
  const utc = (iso: string) => Date.parse(iso);

  const airport = (icao: string, tzId: string) => ({
    id: 1,
    icao,
    iata: icao,
    lat: 0,
    lon: 0,
    tz: tzId,
    name: icao,
    municipality: null,
    type: 'large_airport',
    continent: 'EU',
    country: 'DK',
    custom: false,
  });

  // Departure in Copenhagen (+02:00 in June), arrival in New York (-04:00), so
  // a time read in the wrong timezone shows up as a different instant.
  const flight = (
    departure: Record<string, unknown>,
    arrival: Record<string, unknown>,
  ) => ({
    departure: {
      airport: { icao: 'EKCH', timeZone: 'Europe/Copenhagen' },
      ...departure,
    },
    arrival: {
      airport: { icao: 'KJFK', timeZone: 'America/New_York' },
      ...arrival,
    },
  });

  const lookup = async (body: unknown) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json(body)),
    );
    const result = await getFlightRoute('SK728');
    return result[0]!;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    getConfig.mockResolvedValue({
      integrations: {
        aeroDataBoxKey: 'test-api-key',
        aeroDataBoxEndpoint: 'rapidapi',
      },
    });
    getAirportByIcao.mockImplementation(async (icao: string) =>
      icao === 'EKCH'
        ? airport('EKCH', 'Europe/Copenhagen')
        : airport('KJFK', 'America/New_York'),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('leaves takeoff and landing empty before the flight has a runway time', async () => {
    const result = await lookup([
      flight(
        { revisedTime: { utc: '2026-06-15T08:05:00Z' } },
        { revisedTime: { utc: '2026-06-15T11:45:00Z' } },
      ),
    ]);

    expect(result.departure?.getTime()).toBe(utc('2026-06-15T08:05:00Z'));
    expect(result.departure?.timeZone).toBe('Europe/Copenhagen');
    expect(result.arrival?.getTime()).toBe(utc('2026-06-15T11:45:00Z'));
    expect(result.arrival?.timeZone).toBe('America/New_York');
    expect(result.takeoffActual).toBeNull();
    expect(result.landingActual).toBeNull();
  });

  it('reads takeoff and landing from runwayTime in each airport timezone', async () => {
    const result = await lookup([
      flight(
        {
          revisedTime: { utc: '2026-06-15T08:05:00Z' },
          runwayTime: { utc: '2026-06-15T08:22:00Z' },
        },
        {
          revisedTime: { utc: '2026-06-15T11:45:00Z' },
          runwayTime: { utc: '2026-06-15T11:32:00Z' },
        },
      ),
    ]);

    expect(result.departure?.getTime()).toBe(utc('2026-06-15T08:05:00Z'));
    expect(result.takeoffActual?.getTime()).toBe(utc('2026-06-15T08:22:00Z'));
    expect(result.takeoffActual?.timeZone).toBe('Europe/Copenhagen');
    expect(result.landingActual?.getTime()).toBe(utc('2026-06-15T11:32:00Z'));
    expect(result.landingActual?.timeZone).toBe('America/New_York');
  });

  it('reads a landed flight as AeroDataBox sends it', async () => {
    // SK 1213 CPH-AAL on 2026-12-12, trimmed from a live response.
    const result = await lookup([
      flight(
        {
          scheduledTime: {
            utc: '2026-12-12 12:10Z',
            local: '2026-12-12 13:10+01:00',
          },
          revisedTime: {
            utc: '2026-12-12 12:50Z',
            local: '2026-12-12 13:50+01:00',
          },
          runwayTime: {
            utc: '2026-12-12 13:17Z',
            local: '2026-12-12 14:17+01:00',
          },
        },
        {
          scheduledTime: {
            utc: '2026-12-12 13:00Z',
            local: '2026-12-12 14:00+01:00',
          },
          revisedTime: {
            utc: '2026-12-12 13:48Z',
            local: '2026-12-12 14:48+01:00',
          },
          runwayTime: {
            utc: '2026-12-12 13:48Z',
            local: '2026-12-12 14:48+01:00',
          },
        },
      ),
    ]);

    expect(result.departure?.getTime()).toBe(utc('2026-12-12T12:50:00Z'));
    expect(result.takeoffActual?.getTime()).toBe(utc('2026-12-12T13:17:00Z'));
    expect(result.landingActual?.getTime()).toBe(utc('2026-12-12T13:48:00Z'));
  });

  it('ignores a runway time in the future', async () => {
    const soon = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const result = await lookup([
      flight(
        { runwayTime: { utc: '2026-06-15T08:22:00Z' } },
        { runwayTime: { utc: soon } },
      ),
    ]);

    expect(result.takeoffActual?.getTime()).toBe(utc('2026-06-15T08:22:00Z'));
    expect(result.landingActual).toBeNull();
  });

  it('never uses predictedTime', async () => {
    const result = await lookup([
      flight(
        {
          revisedTime: { utc: '2026-06-15T08:05:00Z' },
          predictedTime: { utc: '2026-06-15T12:00:00Z' },
        },
        {
          revisedTime: { utc: '2026-06-15T11:45:00Z' },
          predictedTime: { utc: '2026-06-15T18:00:00Z' },
        },
      ),
    ]);

    expect(result.departure?.getTime()).toBe(utc('2026-06-15T08:05:00Z'));
    expect(result.arrival?.getTime()).toBe(utc('2026-06-15T11:45:00Z'));
    expect(result.takeoffActual).toBeNull();
    expect(result.landingActual).toBeNull();
  });

  it('reads the local member when utc is missing', async () => {
    const result = await lookup([
      flight(
        {
          revisedTime: {
            utc: '2026-03-08T00:30:00Z',
            local: '2026-03-08 01:30+01:00',
          },
        },
        {
          revisedTime: {
            local: '2026-03-08 00:00-04:00',
          },
        },
      ),
    ]);

    expect(result.departure?.getTime()).toBe(utc('2026-03-08T00:30:00Z'));
    expect(result.departure?.timeZone).toBe('Europe/Copenhagen');
    expect(result.arrival?.getTime()).toBe(utc('2026-03-08T04:00:00Z'));
    expect(result.arrival?.timeZone).toBe('America/New_York');
  });

  it('does not take the schedule for the actual time', async () => {
    // PG 154 USM-BKK on 2026-11-09, which had no live data for the departure.
    const result = await lookup([
      flight(
        { scheduledTime: { utc: '2026-11-09 09:30Z' } },
        {
          scheduledTime: { utc: '2026-11-09 10:45Z' },
          revisedTime: { utc: '2026-11-09 11:14Z' },
        },
      ),
    ]);

    expect(result.departure).toBeNull();
    expect(result.departureScheduled?.getTime()).toBe(
      utc('2026-11-09T09:30:00Z'),
    );
    expect(result.arrival?.getTime()).toBe(utc('2026-11-09T11:14:00Z'));
  });

  it('matches the aircraft from the model in the flight response', async () => {
    const aircraft = { id: 7, icao: 'A20N', name: 'Airbus A320neo' };
    getAircraftByLooseName.mockResolvedValueOnce(aircraft);
    const result = await lookup([
      {
        ...flight({}, {}),
        aircraft: { reg: 'EI-SIK', model: 'Airbus A320 NEO' },
      },
    ]);

    expect(getAircraftByLooseName).toHaveBeenCalledWith('Airbus A320 NEO');
    expect(result.aircraft).toBe(aircraft);
    expect(result.aircraftReg).toBe('EI-SIK');
  });

  it('reads the departure and arrival runways', async () => {
    const result = await lookup([flight({ runway: '22R' }, { runway: '04L' })]);

    expect(result.departureRunway).toBe('22R');
    expect(result.arrivalRunway).toBe('04L');
  });

  it('leaves the runways empty when AeroDataBox has none', async () => {
    const result = await lookup([flight({}, {})]);

    expect(result.departureRunway).toBeNull();
    expect(result.arrivalRunway).toBeNull();
  });
});
