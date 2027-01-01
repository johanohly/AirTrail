import { parseISO } from 'date-fns';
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
    vi.unstubAllEnvs();
  });

  it('maps gate times, runway times and the schedule to separate fields', async () => {
    mockFetch([leg]);

    const [result] = await getFlightRoute('UA 1668', {
      date: parseISO('2026-12-18'),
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
      date: parseISO('2026-12-18'),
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
      date: parseISO('2026-12-18'),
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
      date: parseISO('2026-12-18'),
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
      date: parseISO('2026-12-18'),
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
      date: parseISO('2026-12-18'),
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
      date: parseISO('2026-12-18'),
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
      date: parseISO('2026-12-18'),
    });

    expect(result!.departureTerminal).toBe('1');
    expect(result!.arrivalTerminal).toBe('2');
    expect(result!.departureGate).toBe('33');
    expect(result!.arrivalGate).toBe('D9');
  });

  it('resolves the airline, aircraft and registration', async () => {
    mockFetch([leg]);

    const [result] = await getFlightRoute('UA1668', {
      date: parseISO('2026-12-18'),
    });

    expect(result!.airline).toEqual({ id: 1329, icao: 'UAL' });
    expect(result!.aircraft).toEqual({ id: 10, icao: 'A320' });
    expect(result!.aircraftReg).toBe('N484UA');
    expect(getAircraftByIcao).toHaveBeenCalledWith('A320');
  });

  it('sends the key in the X-Api-Key header with the requested date', async () => {
    const fetchMock = mockFetch([leg]);

    await getFlightRoute('UA1668', {
      date: parseISO('2026-12-18'),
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

  it('asks for the current flight without a date', async () => {
    const fetchMock = mockFetch([leg]);

    await getFlightRoute('UA1668');

    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      'https://www.flightera.net/dapi/v1/flight/info?flnr=UA1668',
    ]);
  });

  it.each(['Europe/Copenhagen', 'America/New_York'])(
    'asks for the chosen day on a server in %s',
    async (zone) => {
      vi.stubEnv('TZ', zone);
      const fetchMock = mockFetch([leg]);

      await getFlightRoute('UA1668', { date: parseISO('2026-12-18') });

      expect(fetchMock.mock.calls[0]![0]).toContain('&date=2026-12-18');
    },
  );

  it('keeps a terminal name that starts with a T', async () => {
    mockFetch([{ ...leg, arrival_terminal: 'TBIT' }]);

    const [result] = await getFlightRoute('UA1668');

    expect(result!.arrivalTerminal).toBe('TBIT');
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
      date: parseISO('2026-12-18'),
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
      date: parseISO('2026-12-18'),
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

  it('says when the key is rejected', async () => {
    mockFetch({ error: 'invalid key', code: 'invalid_key' }, 403);

    await expect(getFlightRoute('UA1668')).rejects.toMatchObject({
      message: 'Flightera rejected the API key',
    });
  });

  it('says when the credits are used up', async () => {
    mockFetch({ error: 'quota exceeded', code: 'quota_exceeded' }, 402);

    await expect(getFlightRoute('UA1668')).rejects.toMatchObject({
      message: 'Your Flightera credits are used up',
    });
  });

  it('maps a date outside the plan to invalid_date', async () => {
    mockFetch({ error: 'out of range', code: 'date_out_of_range' }, 400);

    await expect(
      getFlightRoute('UA644', { date: parseISO('2023-04-11') }),
    ).rejects.toMatchObject({ kind: 'invalid_date' });
  });

  it('maps HTTP 404 to not_found', async () => {
    mockFetch({ error: 'nothing found', code: 'not_found' }, 404);

    await expect(
      getFlightRoute('UA1668', { date: parseISO('2026-12-18') }),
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
