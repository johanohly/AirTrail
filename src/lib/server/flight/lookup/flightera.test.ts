import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FlightLookupError } from './errors';
import { getAircraftFromReg, getFlightRoute } from './flightera';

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
    integrations: { flighteraKey: 'test-api-key' },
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

const departureAirport = {
  id: 1,
  icao: 'KAUS',
  iata: 'AUS',
  tz: 'America/Chicago',
};
const arrivalAirport = {
  id: 2,
  icao: 'KSFO',
  iata: 'SFO',
  tz: 'America/Los_Angeles',
};

/* Trimmed from a real /flight/info response for UA1668 on 2026-12-18. */
const leg = {
  flnr: 'UA1668',
  date: '2026-12-18T00:00:00Z',
  departure_icao: 'KAUS',
  arrival_icao: 'KSFO',
  departure_terminal: '1',
  departure_gate: '33',
  arrival_terminal: 'T2',
  arrival_gate: 'D9',
  scheduled_departure_utc: '2026-12-18T14:40:00Z',
  actual_departure_utc: '2026-12-18T14:42:21Z',
  actual_departure_is_estimated: false,
  gate_departure_utc: '2026-12-18T14:32:00Z',
  takeoff_utc: '2026-12-18T14:42:21Z',
  scheduled_arrival_utc: '2026-12-18T18:50:00Z',
  actual_arrival_utc: '2026-12-18T17:54:51Z',
  actual_arrival_is_estimated: false,
  arrival_label: 'runway',
  landing_utc: '2026-12-18T17:54:51Z',
  gate_arrival_utc: '2026-12-18T18:45:00Z',
  airline_iata: 'UA',
  airline_icao: 'UAL',
  reg: 'N484UA',
  model: 'A320',
};

const utc = (iso: string) => Date.parse(iso);

const mockFetch = (body: unknown, status = 200) => {
  const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) =>
    Response.json(body, { status }),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};

describe('Flightera flight lookup', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getAirportByIcao.mockImplementation(async (icao: string) =>
      icao === 'KAUS' ? departureAirport : arrivalAirport,
    );
    getAircraftByIcao.mockResolvedValue({ id: 10, icao: 'A320' });
    getAircraftByLooseName.mockResolvedValue(null);
    getAirlineByIcao.mockResolvedValue({ id: 1329, icao: 'UAL' });
    getAirlineByIata.mockResolvedValue(null);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('maps gate times, runway times and the schedule to separate fields', async () => {
    mockFetch([leg]);

    const [result] = await getFlightRoute('UA 1668', {
      date: new Date('2026-12-18T00:00:00.000Z'),
    });

    expect(result).toBeDefined();
    expect(result!.departure?.getTime()).toBe(utc('2026-12-18T14:32:00Z'));
    expect(result!.arrival?.getTime()).toBe(utc('2026-12-18T18:45:00Z'));
    expect(result!.departureScheduled?.getTime()).toBe(
      utc('2026-12-18T14:40:00Z'),
    );
    expect(result!.arrivalScheduled?.getTime()).toBe(
      utc('2026-12-18T18:50:00Z'),
    );
    expect(result!.takeoffActual?.getTime()).toBe(utc('2026-12-18T14:42:21Z'));
    expect(result!.landingActual?.getTime()).toBe(utc('2026-12-18T17:54:51Z'));
  });

  it('uses takeoff_utc and landing_utc, not a gate-in actual_arrival', async () => {
    mockFetch([
      {
        ...leg,
        actual_arrival_utc: '2026-12-18T18:45:00Z',
        arrival_label: 'gate_in',
        landing_utc: '2026-12-18T17:54:51Z',
        takeoff_utc: '2026-12-18T14:42:21Z',
      },
    ]);

    const [result] = await getFlightRoute('UA1668', {
      date: new Date('2026-12-18T00:00:00.000Z'),
    });

    expect(result!.arrival?.getTime()).toBe(utc('2026-12-18T18:45:00Z'));
    expect(result!.landingActual?.getTime()).toBe(utc('2026-12-18T17:54:51Z'));
    expect(result!.takeoffActual?.getTime()).toBe(utc('2026-12-18T14:42:21Z'));
  });

  it('fills arrival from a gate-in actual_arrival when gate_arrival is missing', async () => {
    mockFetch([
      {
        ...leg,
        gate_arrival_utc: null,
        actual_arrival_utc: '2026-12-18T18:45:00Z',
        arrival_label: 'gate_in',
        landing_utc: '2026-12-18T17:54:51Z',
      },
    ]);

    const [result] = await getFlightRoute('UA1668', {
      date: new Date('2026-12-18T00:00:00.000Z'),
    });

    expect(result!.arrival?.getTime()).toBe(utc('2026-12-18T18:45:00Z'));
    expect(result!.landingActual?.getTime()).toBe(utc('2026-12-18T17:54:51Z'));
  });

  it('does not treat actual_departure as a takeoff', async () => {
    mockFetch([
      {
        ...leg,
        takeoff_utc: null,
        actual_departure_utc: '2026-12-18T14:42:21Z',
        actual_departure_is_estimated: false,
      },
    ]);

    const [result] = await getFlightRoute('UA1668', {
      date: new Date('2026-12-18T00:00:00.000Z'),
    });

    expect(result!.takeoffActual).toBeNull();
    expect(result!.departure?.getTime()).toBe(utc('2026-12-18T14:32:00Z'));
  });

  it('ignores an unlabelled actual_arrival as a landing', async () => {
    mockFetch([
      {
        ...leg,
        landing_utc: null,
        arrival_label: null,
        actual_arrival_utc: '2026-12-18T17:54:51Z',
      },
    ]);

    const [result] = await getFlightRoute('UA1668', {
      date: new Date('2026-12-18T00:00:00.000Z'),
    });

    expect(result!.landingActual).toBeNull();
    expect(result!.arrival?.getTime()).toBe(utc('2026-12-18T18:45:00Z'));
  });

  it('uses actual_arrival as landing only when it is labelled runway', async () => {
    mockFetch([
      {
        ...leg,
        takeoff_utc: null,
        landing_utc: null,
        actual_arrival_utc: '2026-12-18T17:54:51Z',
        arrival_label: 'runway',
        actual_arrival_is_estimated: false,
      },
    ]);

    const [result] = await getFlightRoute('UA1668', {
      date: new Date('2026-12-18T00:00:00.000Z'),
    });

    expect(result!.takeoffActual).toBeNull();
    expect(result!.landingActual?.getTime()).toBe(utc('2026-12-18T17:54:51Z'));
  });

  it('leaves block times empty when Flightera has no gate time', async () => {
    mockFetch([
      {
        ...leg,
        gate_departure_utc: null,
        gate_arrival_utc: null,
        arrival_label: 'runway',
      },
    ]);

    const [result] = await getFlightRoute('UA1668', {
      date: new Date('2026-12-18T00:00:00.000Z'),
    });

    expect(result!.departure).toBeNull();
    expect(result!.arrival).toBeNull();
    expect(result!.departureScheduled?.getTime()).toBe(
      utc('2026-12-18T14:40:00Z'),
    );
    expect(result!.takeoffActual?.getTime()).toBe(utc('2026-12-18T14:42:21Z'));
    expect(result!.landingActual?.getTime()).toBe(utc('2026-12-18T17:54:51Z'));
  });

  it('normalises the terminal prefix and keeps gates', async () => {
    mockFetch([leg]);

    const [result] = await getFlightRoute('UA1668', {
      date: new Date('2026-12-18T00:00:00.000Z'),
    });

    expect(result!.departureTerminal).toBe('1');
    expect(result!.arrivalTerminal).toBe('2');
    expect(result!.departureGate).toBe('33');
    expect(result!.arrivalGate).toBe('D9');
  });

  it('resolves the airline, aircraft and registration', async () => {
    mockFetch([leg]);

    const [result] = await getFlightRoute('UA1668', {
      date: new Date('2026-12-18T00:00:00.000Z'),
    });

    expect(result!.airline).toEqual({ id: 1329, icao: 'UAL' });
    expect(result!.aircraft).toEqual({ id: 10, icao: 'A320' });
    expect(result!.aircraftReg).toBe('N484UA');
    expect(getAircraftByIcao).toHaveBeenCalledWith('A320');
  });

  it('sends the key in the X-Api-Key header with the requested date', async () => {
    const fetchMock = mockFetch([leg]);

    await getFlightRoute('UA1668', {
      date: new Date('2026-12-18T00:00:00.000Z'),
    });

    const [url, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toContain('/flight/info?flnr=UA1668&date=2026-12-18');
    expect((init.headers as Record<string, string>)['X-Api-Key']).toBe(
      'test-api-key',
    );
  });

  it('searches a window when no date is given, so the form can offer a choice', async () => {
    const secondLeg = { ...leg, arrival_icao: 'KSAN', arrival_iata: 'SAN' };
    const fetchMock = mockFetch([leg, secondLeg]);

    const results = await getFlightRoute('UA1668');

    const [url] = fetchMock.mock.calls[0] as unknown as [string];
    expect(url).toContain('/flight/search?flnr=UA1668');
    expect(url).toContain('detail=full');
    expect(url).toMatch(/dtFrom=\d{4}-\d{2}-\d{2}&dtTo=\d{4}-\d{2}-\d{2}/);
    expect(results.length).toBeGreaterThan(1);
  });

  it('falls back to the current flight when the window is outside the plan', async () => {
    const fetchMock = vi.fn(async (url: string) =>
      url.includes('/flight/search')
        ? Response.json(
            { error: 'out of range', code: 'date_out_of_range' },
            { status: 400 },
          )
        : Response.json([leg]),
    );
    vi.stubGlobal('fetch', fetchMock);

    const results = await getFlightRoute('UA1668');

    expect(results).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(checkRequest).toHaveBeenCalledTimes(2);
  });

  it('falls back to the current flight when the search returns nothing', async () => {
    const fetchMock = vi.fn(async (url: string) =>
      url.includes('/flight/search')
        ? Response.json({ flights: [] })
        : Response.json([leg]),
    );
    vi.stubGlobal('fetch', fetchMock);

    const results = await getFlightRoute('UA1668');

    expect(results).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(checkRequest).toHaveBeenCalledTimes(2);
  });

  it('does not fall back to the current flight on other search errors', async () => {
    const fetchMock = mockFetch(
      { error: 'bad parameter', code: 'invalid_parameter' },
      400,
    );

    await expect(getFlightRoute('UA1668')).rejects.toThrow(
      'Failed to fetch flight data',
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('drops estimated landing times used as a runway fallback', async () => {
    mockFetch([
      {
        ...leg,
        takeoff_utc: null,
        landing_utc: null,
        arrival_label: 'runway',
        actual_departure_is_estimated: true,
        actual_arrival_is_estimated: true,
      },
    ]);

    const [result] = await getFlightRoute('UA1668', {
      date: new Date('2026-12-18T00:00:00.000Z'),
    });

    expect(result!.takeoffActual).toBeNull();
    expect(result!.landingActual).toBeNull();
    expect(result!.departure?.getTime()).toBe(utc('2026-12-18T14:32:00Z'));
  });

  it('drops runway times that are in the future', async () => {
    mockFetch([
      {
        ...leg,
        takeoff_utc: '2999-01-01T00:00:00Z',
        landing_utc: '2999-01-01T01:00:00Z',
        actual_arrival_utc: '2999-01-01T01:00:00Z',
        arrival_label: 'runway',
      },
    ]);

    const [result] = await getFlightRoute('UA1668', {
      date: new Date('2026-12-18T00:00:00.000Z'),
    });

    expect(result!.takeoffActual).toBeNull();
    expect(result!.landingActual).toBeNull();
  });

  it('skips legs whose airports are unknown to the instance', async () => {
    getAirportByIcao.mockResolvedValue(null);
    mockFetch([leg]);

    await expect(getFlightRoute('UA1668')).rejects.toMatchObject({
      kind: 'not_found',
    });
  });

  it('reports an empty response as not found', async () => {
    mockFetch([]);

    await expect(getFlightRoute('UA1668')).rejects.toBeInstanceOf(
      FlightLookupError,
    );
    await expect(getFlightRoute('UA1668')).rejects.toMatchObject({
      kind: 'not_found',
    });
  });

  it('maps a rejected key to unauthorized', async () => {
    mockFetch({ error: 'invalid key', code: 'invalid_key' }, 403);

    await expect(getFlightRoute('UA1668')).rejects.toMatchObject({
      kind: 'unauthorized',
    });
  });

  it('maps exhausted credits to quota_exceeded', async () => {
    mockFetch({ error: 'quota exceeded', code: 'quota_exceeded' }, 402);

    await expect(getFlightRoute('UA1668')).rejects.toMatchObject({
      kind: 'quota_exceeded',
    });
  });

  it('maps a date outside the plan to invalid_date', async () => {
    mockFetch({ error: 'out of range', code: 'date_out_of_range' }, 400);

    await expect(
      getFlightRoute('UA644', { date: new Date('2023-04-11T00:00:00.000Z') }),
    ).rejects.toMatchObject({ kind: 'invalid_date' });
  });

  it('maps HTTP 404 to not_found', async () => {
    mockFetch({ error: 'nothing found', code: 'not_found' }, 404);

    await expect(
      getFlightRoute('UA1668', { date: new Date('2026-12-18T00:00:00.000Z') }),
    ).rejects.toMatchObject({ kind: 'not_found' });
  });
});

describe('Flightera aircraft lookup', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getAircraftByIcao.mockResolvedValue(null);
    getAircraftByLooseName.mockResolvedValue(null);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('prefers the model, then the model family', async () => {
    const aircraft = { id: 11, icao: 'A20N' };
    getAircraftByLooseName.mockImplementation(async (name: string) =>
      name === 'Airbus A320neo' ? aircraft : null,
    );
    mockFetch({ reg: 'D-AINH', model: 'A320', model_family: 'Airbus A320neo' });

    await expect(getAircraftFromReg('D-AINH')).resolves.toBe(aircraft);
    expect(getAircraftByLooseName).toHaveBeenNthCalledWith(1, 'A320');
    expect(getAircraftByLooseName).toHaveBeenNthCalledWith(2, 'Airbus A320neo');
  });

  it('returns null when the aircraft is unknown', async () => {
    mockFetch({ reg: 'D-AINH', model: 'A320' });

    await expect(getAircraftFromReg('D-AINH')).resolves.toBeNull();
  });

  it('returns null when the request fails', async () => {
    mockFetch({ error: 'not found' }, 404);

    await expect(getAircraftFromReg('D-AINH')).resolves.toBeNull();
  });
});
