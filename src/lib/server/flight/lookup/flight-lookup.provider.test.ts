import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  aerodatabox,
  flightera,
  adsbdb,
  getConfig,
  aerodataboxAircraft,
  flighteraAircraft,
} = vi.hoisted(() => ({
  aerodatabox: vi.fn(),
  flightera: vi.fn(),
  adsbdb: vi.fn(),
  getConfig: vi.fn(),
  aerodataboxAircraft: vi.fn(),
  flighteraAircraft: vi.fn(),
}));

vi.mock('./aerodatabox', () => ({
  getFlightRoute: aerodatabox,
  getAircraftFromReg: aerodataboxAircraft,
}));

vi.mock('./flightera', () => ({
  getFlightRoute: flightera,
  getAircraftFromReg: flighteraAircraft,
}));

vi.mock('./adsbdb', () => ({
  getFlightRoute: adsbdb,
}));

vi.mock('#lib/server/utils/config.ts', () => ({
  appConfig: { get: getConfig },
}));

vi.mock('#lib/server/demo/mode.ts', () => ({
  isPublicDemo: () => false,
}));

import { getFlightRoute, lookupAircraftFromReg } from './flight-lookup';

describe('flight lookup provider selection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    aerodatabox.mockResolvedValue([]);
    flightera.mockResolvedValue([]);
    adsbdb.mockResolvedValue([]);
    aerodataboxAircraft.mockResolvedValue(null);
    flighteraAircraft.mockResolvedValue(null);
  });

  it('prefers AeroDataBox when both keys are configured', async () => {
    getConfig.mockResolvedValue({
      integrations: { aeroDataBoxKey: 'aedbx', flighteraKey: 'flightera' },
    });

    await getFlightRoute('UA1668');

    expect(aerodatabox).toHaveBeenCalledTimes(1);
    expect(flightera).not.toHaveBeenCalled();
  });

  it('uses Flightera when it is the only key', async () => {
    getConfig.mockResolvedValue({
      integrations: { aeroDataBoxKey: null, flighteraKey: 'flightera' },
    });

    await getFlightRoute('UA1668');

    expect(flightera).toHaveBeenCalledTimes(1);
    expect(aerodatabox).not.toHaveBeenCalled();
  });

  it('ignores a blank Flightera key', async () => {
    getConfig.mockResolvedValue({
      integrations: { aeroDataBoxKey: null, flighteraKey: '   ' },
    });

    await getFlightRoute('UA1668');

    expect(adsbdb).toHaveBeenCalledTimes(1);
    expect(flightera).not.toHaveBeenCalled();
  });

  it('falls back to adsbdb without any key', async () => {
    getConfig.mockResolvedValue({ integrations: {} });

    await getFlightRoute('UA1668');

    expect(adsbdb).toHaveBeenCalledTimes(1);
  });

  it('honours an explicit Flightera choice even when AeroDataBox is configured', async () => {
    getConfig.mockResolvedValue({
      integrations: {
        aeroDataBoxKey: 'aedbx',
        flighteraKey: 'flightera',
        flightLookupProvider: 'flightera',
      },
    });

    await getFlightRoute('UA1668');

    expect(flightera).toHaveBeenCalledTimes(1);
    expect(aerodatabox).not.toHaveBeenCalled();
  });

  it('honours an explicit AeroDataBox choice', async () => {
    getConfig.mockResolvedValue({
      integrations: {
        aeroDataBoxKey: 'aedbx',
        flighteraKey: 'flightera',
        flightLookupProvider: 'aerodatabox',
      },
    });

    await getFlightRoute('UA1668');

    expect(aerodatabox).toHaveBeenCalledTimes(1);
    expect(flightera).not.toHaveBeenCalled();
  });

  it('honours an explicit adsbdb choice regardless of keys', async () => {
    getConfig.mockResolvedValue({
      integrations: {
        aeroDataBoxKey: 'aedbx',
        flighteraKey: 'flightera',
        flightLookupProvider: 'adsbdb',
      },
    });

    await getFlightRoute('UA1668');

    expect(adsbdb).toHaveBeenCalledTimes(1);
    expect(aerodatabox).not.toHaveBeenCalled();
    expect(flightera).not.toHaveBeenCalled();
  });

  it('queries and merges every configured provider on the all setting', async () => {
    const from = { id: 1, icao: 'KAUS', iata: 'AUS' };
    const to = { id: 2, icao: 'KSFO', iata: 'SFO' };
    flightera.mockResolvedValue([
      { from, to, aircraftReg: 'N484UA', takeoffActual: 'flightera' },
    ]);
    aerodatabox.mockResolvedValue([
      { from, to, departureRunway: '17R', aircraftReg: 'N484UA' },
    ]);
    getConfig.mockResolvedValue({
      integrations: {
        aeroDataBoxKey: 'aedbx',
        flighteraKey: 'flightera',
        flightLookupProvider: 'all',
      },
    });

    const results = await getFlightRoute('UA1668');

    expect(flightera).toHaveBeenCalledTimes(1);
    expect(aerodatabox).toHaveBeenCalledTimes(1);
    expect(adsbdb).toHaveBeenCalledTimes(1);
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      aircraftReg: 'N484UA',
      takeoffActual: 'flightera',
      departureRunway: '17R',
    });
  });

  it('returns what it can when one merged provider fails', async () => {
    const from = { id: 1, icao: 'KAUS', iata: 'AUS' };
    const to = { id: 2, icao: 'KSFO', iata: 'SFO' };
    flightera.mockRejectedValue(new Error('quota exceeded'));
    aerodatabox.mockResolvedValue([{ from, to, aircraftReg: 'N484UA' }]);
    getConfig.mockResolvedValue({
      integrations: {
        aeroDataBoxKey: 'aedbx',
        flighteraKey: 'flightera',
        flightLookupProvider: 'all',
      },
    });

    const results = await getFlightRoute('UA1668');

    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ aircraftReg: 'N484UA' });
  });

  it('falls back to automatic when the chosen provider has no key', async () => {
    getConfig.mockResolvedValue({
      integrations: {
        flighteraKey: 'flightera',
        flightLookupProvider: 'aerodatabox',
      },
    });

    await getFlightRoute('UA1668');

    expect(flightera).toHaveBeenCalledTimes(1);
    expect(aerodatabox).not.toHaveBeenCalled();
  });
});

describe('aircraft lookup provider selection', () => {
  const aircraft = { id: 11, icao: 'A20N' };

  beforeEach(() => {
    vi.clearAllMocks();
    aerodataboxAircraft.mockResolvedValue(null);
    flighteraAircraft.mockResolvedValue(null);
  });

  it('uses AeroDataBox when both keys are configured', async () => {
    aerodataboxAircraft.mockResolvedValue(aircraft);
    getConfig.mockResolvedValue({
      integrations: { aeroDataBoxKey: 'aedbx', flighteraKey: 'flightera' },
    });

    await expect(lookupAircraftFromReg('D-AINH')).resolves.toBe(aircraft);
    expect(aerodataboxAircraft).toHaveBeenCalledWith('D-AINH');
    expect(flighteraAircraft).not.toHaveBeenCalled();
  });

  it('uses Flightera when it is the only key', async () => {
    flighteraAircraft.mockResolvedValue(aircraft);
    getConfig.mockResolvedValue({
      integrations: { aeroDataBoxKey: null, flighteraKey: 'flightera' },
    });

    await expect(lookupAircraftFromReg('D-AINH')).resolves.toBe(aircraft);
    expect(flighteraAircraft).toHaveBeenCalledWith('D-AINH');
    expect(aerodataboxAircraft).not.toHaveBeenCalled();
  });

  it('honours an explicit Flightera choice even when AeroDataBox is configured', async () => {
    flighteraAircraft.mockResolvedValue(aircraft);
    getConfig.mockResolvedValue({
      integrations: {
        aeroDataBoxKey: 'aedbx',
        flighteraKey: 'flightera',
        flightLookupProvider: 'flightera',
      },
    });

    await expect(lookupAircraftFromReg('D-AINH')).resolves.toBe(aircraft);
    expect(flighteraAircraft).toHaveBeenCalledWith('D-AINH');
    expect(aerodataboxAircraft).not.toHaveBeenCalled();
  });
});
