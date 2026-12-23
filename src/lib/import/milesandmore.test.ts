import { beforeEach, describe, expect, it, vi } from 'vitest';

import { processMilesAndMoreFile } from './milesandmore';

const { getAirportByIata, getAirlineByIata, getAircraftByIcao } = vi.hoisted(
  () => ({
    getAirportByIata: vi.fn(
      async (
        iata: string,
      ): Promise<{ id: string; iata: string; tz: string } | null> => ({
        id: iata,
        iata,
        tz: 'UTC',
      }),
    ),
    getAirlineByIata: vi.fn(
      async (iata: string): Promise<{ id: string; iata: string } | null> => ({
        id: iata,
        iata,
      }),
    ),
    getAircraftByIcao: vi.fn(async (icao: string) => ({ id: icao, icao })),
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
  getAirportByIata,
}));

vi.mock('#lib/utils/data/airlines.ts', () => ({
  getAirlineByIata,
}));

vi.mock('#lib/utils/data/aircraft.ts', () => ({
  getAircraftByIcao,
}));

const baseSegment = {
  DepartureDate: '2025-03-01',
  ArrivalDate: '2025-03-01',
  OriginCityCode: 'ZRH  ',
  OriginCityName: 'Zurich',
  DestinationCityCode: 'BER  ',
  DestinationCityName: 'Berlin',
  OriginAirportCode: 'ZRH',
  OriginAirportName: 'Zurich Airport',
  DestinationAirportCode: 'BER',
  DestinationAirportName: 'Berlin Brandenburg Apt',
  StatusPoints: 20,
  GupPoints: 0,
  HonPoints: 0,
  AirlineDesignatorCode: 'LX   ',
  FlightNumber: 962,
  CompartmentClass: 'M',
  AircraftCode: '320  ',
  Distance: 405,
  TimeOnPlane: 5100,
  StatusMiles: 0,
  AwardMiles: 552,
  DepartureTime: '2025-03-01T19:55:00.000+0000',
  ArrivalTime: '2025-03-01T21:20:00.000+0000',
  Honmiles: 0,
  PnrrecordLocator: 'ABC123',
};

const fileWith = (segments: Record<string, unknown>[]) =>
  JSON.stringify({ SegmentListResponses: segments });

const defaultOptions = {
  filterOwner: false,
  airlineFromFlightNumber: false,
  importMode: 'personal' as const,
};

describe('processMilesAndMoreFile', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('leaves a missing duration empty in older segment lists', async () => {
    const result = await processMilesAndMoreFile(
      fileWith([
        {
          ...baseSegment,
          TimeOnPlane: null,
          DepartureTime: null,
          ArrivalTime: null,
        },
      ]),
      defaultOptions,
    );
    expect(result.flights[0]?.duration).toBeNull();
  });

  it('imports a normal segment', async () => {
    const result = await processMilesAndMoreFile(
      fileWith([baseSegment]),
      defaultOptions,
    );

    expect(result.flights).toHaveLength(1);
    const flight = result.flights[0]!;
    expect(flight.date).toBe('2025-03-01');
    expect(flight.datePrecision).toBe('day');
    expect(flight.flightNumber).toBe('LX962');
    expect(flight.duration).toBe(5100);
    expect(flight.departure).toBe('2025-03-01T19:55:00.000Z');
    expect(flight.arrival).toBe('2025-03-01T21:20:00.000Z');
    expect(getAirportByIata).toHaveBeenCalledWith('ZRH');
    expect(getAirportByIata).toHaveBeenCalledWith('BER');
    expect(getAirlineByIata).toHaveBeenCalledWith('LX');
    expect(getAircraftByIcao).toHaveBeenCalledWith('A320');
    expect(flight.passengers[0]?.seatClass).toBe('economy');
    expect(flight.note).toBe(
      'Miles & More: PNR ABC123, 552 award miles, 20 status points',
    );
    expect(result.skippedRows).toBe(0);
  });

  it('trims whitespace-padded fixed-width fields', async () => {
    const result = await processMilesAndMoreFile(
      fileWith([baseSegment]),
      defaultOptions,
    );

    expect(getAirlineByIata).toHaveBeenCalledWith('LX');
    expect(getAircraftByIcao).toHaveBeenCalledWith('A320');
    expect(result.flights[0]?.flightNumber).toBe('LX962');
  });

  it('resolves each distinct entity code once', async () => {
    const secondSegment = { ...baseSegment, FlightNumber: 963 };
    const result = await processMilesAndMoreFile(
      fileWith([baseSegment, secondSegment]),
      defaultOptions,
    );

    expect(result.flights).toHaveLength(2);
    expect(getAirportByIata).toHaveBeenCalledTimes(2);
    expect(getAirlineByIata).toHaveBeenCalledTimes(1);
    expect(getAircraftByIcao).toHaveBeenCalledTimes(1);
  });

  it('handles a missing aircraft code gracefully', async () => {
    const segment = { ...baseSegment, AircraftCode: null };
    const result = await processMilesAndMoreFile(
      fileWith([segment]),
      defaultOptions,
    );

    expect(result.flights).toHaveLength(1);
    expect(result.flights[0]?.aircraft).toBeNull();
    expect(getAircraftByIcao).not.toHaveBeenCalled();
  });

  it('warns and leaves aircraft unset for unmapped IATA type codes', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const segment = { ...baseSegment, AircraftCode: 'ZZZ' };
    const result = await processMilesAndMoreFile(
      fileWith([segment]),
      defaultOptions,
    );

    expect(result.flights[0]?.aircraft).toBeNull();
    expect(getAircraftByIcao).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('unmapped aircraft type code "ZZZ"'),
    );
    warnSpy.mockRestore();
  });

  it('handles missing departure/arrival times as date-only', async () => {
    const segment = {
      ...baseSegment,
      DepartureTime: null,
      ArrivalTime: null,
    };
    delete (segment as Record<string, unknown>).DepartureTime;
    delete (segment as Record<string, unknown>).ArrivalTime;

    const result = await processMilesAndMoreFile(
      fileWith([segment]),
      defaultOptions,
    );

    expect(result.flights).toHaveLength(1);
    expect(result.flights[0]?.departure).toBeNull();
    expect(result.flights[0]?.arrival).toBeNull();
    expect(result.flights[0]?.date).toBe('2025-03-01');
  });

  it('drops exact times when arrival precedes departure, but keeps the flight', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const segment = {
      ...baseSegment,
      DepartureTime: '2025-03-01T21:20:00.000+0000',
      ArrivalTime: '2025-03-01T19:55:00.000+0000',
    };

    const result = await processMilesAndMoreFile(
      fileWith([segment]),
      defaultOptions,
    );

    expect(result.flights).toHaveLength(1);
    expect(result.flights[0]?.departure).toBeNull();
    expect(result.flights[0]?.arrival).toBeNull();
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('arrival before departure'),
    );
    warnSpy.mockRestore();
  });

  it('reports unknown airport codes', async () => {
    getAirportByIata.mockImplementationOnce(async () => null);
    const result = await processMilesAndMoreFile(
      fileWith([baseSegment]),
      defaultOptions,
    );

    expect(result.unknowns.airports.ZRH).toEqual([0]);
  });

  it('reports unknown airline codes', async () => {
    getAirlineByIata.mockResolvedValueOnce(null);
    const result = await processMilesAndMoreFile(
      fileWith([baseSegment]),
      defaultOptions,
    );

    expect(result.unknowns.airlines.LX).toEqual([0]);
  });

  it('reports unknown aircraft type codes', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const segment = { ...baseSegment, AircraftCode: 'ZZZ' };
    const result = await processMilesAndMoreFile(
      fileWith([segment]),
      defaultOptions,
    );

    expect(result.unknowns.aircraft.ZZZ).toEqual([0]);
    warnSpy.mockRestore();
  });

  it.each([
    ['290', 'E290'],
    ['295', 'E295'],
  ])(
    'maps Embraer E2 IATA code %s to ICAO %s, not the first-gen E-Jet code',
    async (aircraftCode, icaoCode) => {
      const segment = { ...baseSegment, AircraftCode: aircraftCode };
      await processMilesAndMoreFile(fileWith([segment]), defaultOptions);

      expect(getAircraftByIcao).toHaveBeenCalledWith(icaoCode);
    },
  );

  it.each(['757', '767', '787', 'AT7'])(
    'leaves ambiguous generic aircraft code %s unmapped',
    async (aircraftCode) => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const segment = { ...baseSegment, AircraftCode: aircraftCode };
      const result = await processMilesAndMoreFile(
        fileWith([segment]),
        defaultOptions,
      );

      expect(result.flights[0]?.aircraft).toBeNull();
      expect(getAircraftByIcao).not.toHaveBeenCalled();
      expect(result.unknowns.aircraft[aircraftCode]).toEqual([0]);
      warnSpy.mockRestore();
    },
  );

  it('uses aircraftMapping overrides instead of the static IATA table', async () => {
    const mappedAircraft = { id: 'mapped', icao: 'A320' };
    const result = await processMilesAndMoreFile(fileWith([baseSegment]), {
      ...defaultOptions,
      aircraftMapping: { '320': mappedAircraft as never },
    });

    expect(result.flights[0]?.aircraft).toBe(mappedAircraft);
    expect(getAircraftByIcao).not.toHaveBeenCalled();
  });

  it.each([
    ['F', 'first'],
    ['C', 'business'],
    ['P', 'business'],
    ['M', 'economy'],
    ['Y', 'economy'],
    ['E', 'economy+'],
    ['W', 'economy+'],
    ['G', 'economy+'],
    ['N', 'economy+'],
  ])('maps compartment class %s to %s', async (compartmentClass, expected) => {
    const segment = { ...baseSegment, CompartmentClass: compartmentClass };
    const result = await processMilesAndMoreFile(
      fileWith([segment]),
      defaultOptions,
    );

    expect(result.flights[0]?.passengers[0]?.seatClass).toBe(expected);
  });

  it('warns and leaves seat class unset for unknown compartment class codes', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const segment = { ...baseSegment, CompartmentClass: 'X' };
    const result = await processMilesAndMoreFile(
      fileWith([segment]),
      defaultOptions,
    );

    expect(result.flights[0]?.passengers[0]?.seatClass).toBeNull();
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('unknown compartment class code "X"'),
    );
    warnSpy.mockRestore();
  });

  it('skips segments missing an origin or destination code', async () => {
    const segment = { ...baseSegment, OriginAirportCode: '' };
    const result = await processMilesAndMoreFile(
      fileWith([segment]),
      defaultOptions,
    );

    expect(result.flights).toHaveLength(0);
    expect(result.skippedRows).toBe(1);
  });

  it('skips a segment with the origin code entirely absent without rejecting the whole file', async () => {
    const incompleteSegment = { ...baseSegment };
    delete (incompleteSegment as Record<string, unknown>).OriginAirportCode;

    const result = await processMilesAndMoreFile(
      fileWith([incompleteSegment, baseSegment]),
      defaultOptions,
    );

    expect(result.flights).toHaveLength(1);
    expect(result.skippedRows).toBe(1);
  });

  it('skips a segment with the airline designator code entirely absent without rejecting the whole file', async () => {
    const incompleteSegment = { ...baseSegment };
    delete (incompleteSegment as Record<string, unknown>).AirlineDesignatorCode;

    const result = await processMilesAndMoreFile(
      fileWith([incompleteSegment, baseSegment]),
      defaultOptions,
    );

    expect(result.flights).toHaveLength(1);
    expect(result.skippedRows).toBe(1);
  });

  it('skips a segment with the flight number entirely absent without rejecting the whole file', async () => {
    const incompleteSegment = { ...baseSegment };
    delete (incompleteSegment as Record<string, unknown>).FlightNumber;

    const result = await processMilesAndMoreFile(
      fileWith([incompleteSegment, baseSegment]),
      defaultOptions,
    );

    expect(result.flights).toHaveLength(1);
    expect(result.skippedRows).toBe(1);
  });

  it.each([
    [
      'a missing departure date',
      (() => {
        const segment = { ...baseSegment };
        delete (segment as Record<string, unknown>).DepartureDate;
        return segment;
      })(),
    ],
    [
      'an impossible departure date',
      { ...baseSegment, DepartureDate: '2025-02-31' },
    ],
    ['a malformed arrival date', { ...baseSegment, ArrivalDate: 'not-a-date' }],
  ])('skips a segment with %s and imports valid rows', async (_, segment) => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const result = await processMilesAndMoreFile(
      fileWith([segment, baseSegment]),
      defaultOptions,
    );

    expect(result.flights).toHaveLength(1);
    expect(result.flights[0]?.flightNumber).toBe('LX962');
    expect(result.skippedRows).toBe(1);
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('skipping invalid segment 1'),
      expect.any(String),
    );
    warnSpy.mockRestore();
  });

  describe('Lufthansa trip history', () => {
    const trip = (
      meta: Record<string, unknown> = {},
      stops: Record<string, unknown> = {},
    ) => ({
      departure: {
        airportCode: 'FRA',
        cityName: 'Frankfurt',
        localDate: '19.11.2026',
        localTime: '12:05',
      },
      arrival: {
        airportCode: 'CPH',
        cityName: 'Copenhagen',
        localDate: '19.11.2026',
        localTime: '13:30',
      },
      ...stops,
      meta: {
        airportCodes: [],
        bookingCode: 'ABC123',
        classLabel: 'ECONOMY',
        currentSegmentStatuses: ['CONFIRMED'],
        directFlight: true,
        flightNumber: 'LH826',
        identifyingPassenger: { firstName: 'ALEX', lastName: 'EXAMPLE' },
        marketingBookingClass: 'L',
        numberOfStops: 0,
        operatingCarriers: ['LH'],
        tripDurationInMin: 85,
        ...meta,
      },
    });
    const tripsFile = (trips: unknown[]) =>
      JSON.stringify({ content: trips, number: 0, totalElements: 1 });

    beforeEach(() => {
      const zones: Record<string, string> = {
        FRA: 'Europe/Berlin',
        CPH: 'Europe/Copenhagen',
        MUC: 'Europe/Berlin',
        AMS: 'Europe/Amsterdam',
        VIE: 'Europe/Vienna',
        NRT: 'Asia/Tokyo',
        HNL: 'Pacific/Honolulu',
        HAM: 'Europe/Berlin',
        SIN: 'Asia/Singapore',
        SFO: 'America/Los_Angeles',
        LAX: 'America/Los_Angeles',
        SYD: 'Australia/Sydney',
      };
      const positions: Record<string, [number, number]> = {
        FRA: [50, 8],
        CPH: [55, 12],
        MUC: [48, 11],
        AMS: [52, 5],
        VIE: [48, 16],
        NRT: [36, 140],
        HNL: [21, -158],
        HAM: [54, 10],
        SIN: [1, 104],
        SFO: [38, -122],
        LAX: [34, -118],
        SYD: [-34, 151],
      };
      getAirportByIata.mockImplementation(async (iata: string) => ({
        id: iata,
        iata,
        lat: positions[iata]?.[0] ?? 0,
        lon: positions[iata]?.[1] ?? 0,
        tz: zones[iata] ?? 'UTC',
      }));
    });

    it("imports a trip with its local times in each airport's zone", async () => {
      const result = await processMilesAndMoreFile(
        tripsFile([trip()]),
        defaultOptions,
      );

      expect(result.flights).toHaveLength(1);
      const flight = result.flights[0]!;
      expect(flight.date).toBe('2026-11-19');
      expect(flight.departure).toBe('2026-11-19T11:05:00.000Z');
      expect(flight.arrival).toBe('2026-11-19T12:30:00.000Z');
      expect(flight.flightNumber).toBe('LH826');
      expect(getAirlineByIata).toHaveBeenCalledWith('LH');
      expect(flight.duration).toBe(5100);
      expect(flight.aircraft).toBeNull();
      expect(flight.passengers[0]?.seatClass).toBe('economy');
      expect(flight.note).toBe('Lufthansa: PNR ABC123');
      expect(result.skippedRows).toBe(0);
    });

    it.each([
      ['BUSINESS', 'Z', 'business'],
      ['PREMIUM_ECONOMY', 'N', 'economy+'],
      ['FIRST', 'F', 'first'],
      ['SOMETHING_NEW', 'C', 'business'],
    ])('maps cabin %s (class %s) to %s', async (label, letter, expected) => {
      const result = await processMilesAndMoreFile(
        tripsFile([trip({ classLabel: label, marketingBookingClass: letter })]),
        defaultOptions,
      );
      expect(result.flights[0]?.passengers[0]?.seatClass).toBe(expected);
    });

    const stop = (
      airportCode: string,
      localTime: string | null,
      localDate = '19.11.2026',
    ) => ({ airportCode, localTime, localDate });
    const connection = (
      airportCodes = ['FRA'],
      meta: Record<string, unknown> = {},
      departure = stop('AMS', '09:20'),
      arrival = stop('VIE', '14:10'),
    ) => ({
      departure,
      arrival,
      meta: {
        airportCodes,
        numberOfStops: airportCodes.length,
        operatingCarriers: ['LH', 'OS'],
        meansOfTransport: 'AIR',
        directFlight: false,
        ...meta,
      },
    });
    const importTrip = async (value: unknown) =>
      (await processMilesAndMoreFile(tripsFile([value]), defaultOptions))
        .flights;

    it('keeps only the known times and carriers of a connection', async () => {
      const flights = await importTrip(connection());
      expect(flights).toMatchObject([
        {
          date: '2026-11-19',
          from: { iata: 'AMS' },
          to: { iata: 'FRA' },
          airline: { iata: 'LH' },
          flightNumber: null,
          departure: '2026-11-19T08:20:00.000Z',
          arrival: null,
        },
        {
          date: '2026-11-19',
          from: { iata: 'FRA' },
          to: { iata: 'VIE' },
          airline: { iata: 'OS' },
          flightNumber: null,
          departure: null,
          arrival: '2026-11-19T13:10:00.000Z',
        },
      ]);
      for (const flight of flights) {
        expect(flight.note).not.toContain('estimated');
        expect(flight.passengers[0]?.seatClass).toBeNull();
      }
    });

    it('gives each flight the class of the trip and a duration from its distance', async () => {
      const flights = await importTrip(
        connection(['FRA'], { classLabel: 'BUSINESS', bookingCode: 'ABC123' }),
      );
      expect(flights.map((f) => f.passengers[0]?.seatClass)).toEqual([
        'business',
        'business',
      ]);
      expect(flights.map((f) => f.note)).toEqual([
        'Lufthansa: PNR ABC123, flight 1 of 2 on AMS-FRA-VIE, seat class of the whole trip',
        'Lufthansa: PNR ABC123, flight 2 of 2 on AMS-FRA-VIE, seat class of the whole trip',
      ]);
      // 305 and 625 km, at 805 km/h plus half an hour.
      expect(flights.map((f) => Math.round(f.duration! / 60))).toEqual([
        53, 77,
      ]);
    });

    it('holds every flight back until an unknown airport is mapped', async () => {
      const known = getAirportByIata.getMockImplementation()!;
      getAirportByIata.mockImplementation(async (iata: string) =>
        iata === 'FRA' ? null : known(iata),
      );
      const { unknowns } = await processMilesAndMoreFile(
        tripsFile([connection(['FRA', 'MUC'])]),
        defaultOptions,
      );
      expect(unknowns.airports).toEqual({ FRA: [0, 1, 2] });
    });

    it('drops the times of a trip that arrives before it departs', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const flights = await importTrip(
        connection(['FRA'], {}, stop('AMS', '18:00')),
      );
      expect(flights).toMatchObject([
        { date: '2026-11-19', departure: null, arrival: null },
        { date: '2026-11-19', departure: null, arrival: null },
      ]);
      warn.mockRestore();
    });

    it.each([
      { carriers: ['LH'], expected: 'LH' },
      { carriers: ['LH', 'LH', 'LH'], expected: 'LH' },
      { carriers: ['LH', 'OS', 'LH'], expected: null },
      { carriers: [], expected: null },
    ])(
      'handles a mismatched carrier list $carriers',
      async ({ carriers, expected }) => {
        const flights = await importTrip(
          connection(['FRA'], { operatingCarriers: carriers }),
        );
        expect(flights.map((f) => f.airline?.iata ?? null)).toEqual([
          expected,
          expected,
        ]);
      },
    );

    it.each([
      {
        name: 'arrival on the previous calendar date across the date line',
        from: stop('NRT', '00:30'),
        via: 'HNL',
        to: stop('LAX', '22:30', '18.11.2026'),
        date: '2026-11-18',
        uncertain: false,
      },
      {
        name: 'short last flight after midnight',
        from: stop('AMS', '21:00'),
        via: 'FRA',
        to: stop('VIE', '03:00', '20.11.2026'),
        date: '2026-11-20',
        uncertain: true,
      },
      {
        name: 'long last flight before midnight',
        from: stop('AMS', '12:00'),
        via: 'FRA',
        to: stop('NRT', '14:00', '20.11.2026'),
        date: '2026-11-19',
        uncertain: true,
      },
      {
        name: 'date line with matching endpoint dates',
        from: stop('SYD', '19:00'),
        via: 'NRT',
        to: stop('HNL', '19:00'),
        date: '2026-11-20',
        uncertain: true,
      },
      {
        name: 'different endpoint dates but one day at the stop',
        from: stop('LAX', '09:00'),
        via: 'HNL',
        to: stop('NRT', '15:00', '20.11.2026'),
        date: '2026-11-19',
        uncertain: false,
      },
      {
        name: 'an evening long-haul after a short hop',
        from: stop('HAM', '19:05'),
        via: 'FRA',
        to: stop('SIN', '17:20', '20.11.2026'),
        date: '2026-11-19',
        uncertain: true,
      },
      {
        name: 'a short hop after an overnight long-haul',
        from: stop('SFO', '14:40'),
        via: 'FRA',
        to: stop('CPH', '12:30', '20.11.2026'),
        date: '2026-11-20',
        uncertain: true,
      },
      {
        name: 'a stopover of several days',
        from: stop('AMS', '09:20'),
        via: 'FRA',
        to: stop('VIE', '14:10', '22.11.2026'),
        date: '2026-11-22',
        uncertain: true,
      },
      {
        name: 'arrival exactly at midnight',
        from: stop('AMS', '19:00'),
        via: 'FRA',
        to: stop('VIE', '00:00', '20.11.2026'),
        date: '2026-11-19',
        uncertain: false,
      },
      {
        name: 'missing endpoint times',
        from: stop('AMS', null),
        via: 'FRA',
        to: stop('VIE', null),
        date: '2026-11-19',
        uncertain: false,
      },
    ])(
      'uses the stop time zone for $name',
      async ({ from, via, to, date, uncertain }) => {
        const [first, last] = await importTrip(connection([via], {}, from, to));
        expect(first?.date).toBe('2026-11-19');
        expect(first?.note).not.toContain('estimated');
        expect(last?.date).toBe(date);
        expect(last?.note?.includes('estimated')).toBe(uncertain);
      },
    );

    it('dates the middle flight and leaves both its times blank', async () => {
      const flights = await importTrip(
        connection(
          ['FRA', 'MUC'],
          {},
          stop('AMS', '23:00'),
          stop('VIE', '08:00', '20.11.2026'),
        ),
      );
      expect(flights.map((f) => f.date)).toEqual([
        '2026-11-19',
        '2026-11-20',
        '2026-11-20',
      ]);
      expect(flights[1]).toMatchObject({
        from: { iata: 'FRA' },
        to: { iata: 'MUC' },
        departure: null,
        arrival: null,
        airline: null,
        note: expect.stringContaining('estimated date'),
      });
    });

    it('skips the whole trip for invalid stops, transport, times or cancelled legs', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const invalid = [
        connection([]),
        connection(['']),
        connection(['AB']),
        connection(['FRA', 'fra']),
        connection(['AMS']),
        connection(['VIE']),
        connection(['FRA'], { numberOfStops: 2 }),
        connection(['FRA'], { directFlight: true }),
        connection(['FRA'], { meansOfTransport: 'TRAIN' }),
        trip({ meansOfTransport: 'BUS' }),
        connection(['FRA'], {
          currentSegmentStatuses: ['CONFIRMED', 'CANCELLED'],
        }),
        connection(['FRA'], {}, stop('AMS', '25:00')),
      ];
      const result = await processMilesAndMoreFile(
        tripsFile(invalid),
        defaultOptions,
      );
      expect(result.flights).toEqual([]);
      expect(result.skippedRows).toBe(invalid.length);
      warn.mockRestore();
    });

    it('skips cancelled trips and trips with conflicting stop counts', async () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const result = await processMilesAndMoreFile(
        tripsFile([
          trip({ currentSegmentStatuses: ['CANCELLED'] }),
          trip({ numberOfStops: 1, directFlight: false }),
          trip({ airportCodes: ['MUC'] }),
          trip(),
        ]),
        defaultOptions,
      );
      expect(result.flights).toHaveLength(1);
      expect(result.skippedRows).toBe(3);
      warnSpy.mockRestore();
    });

    it('imports a trip without times as date-only', async () => {
      const result = await processMilesAndMoreFile(
        tripsFile([
          trip(
            {},
            {
              departure: {
                airportCode: 'FRA',
                localDate: '19.11.2026',
                localTime: null,
              },
            },
          ),
        ]),
        defaultOptions,
      );
      expect(result.flights[0]?.departure).toBeNull();
      expect(result.flights[0]?.arrival).toBe('2026-11-19T12:30:00.000Z');
    });

    it('skips a trip with an unreadable flight number', async () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const result = await processMilesAndMoreFile(
        tripsFile([trip({ flightNumber: 'TRAIN' })]),
        defaultOptions,
      );
      expect(result.flights).toHaveLength(0);
      expect(result.skippedRows).toBe(1);
      warnSpy.mockRestore();
    });
  });

  it('rejects invalid JSON', async () => {
    await expect(
      processMilesAndMoreFile('not json', defaultOptions),
    ).rejects.toThrow('Invalid JSON');
  });

  it('rejects a payload missing SegmentListResponses', async () => {
    await expect(
      processMilesAndMoreFile(JSON.stringify({ foo: 'bar' }), defaultOptions),
    ).rejects.toThrow();
  });
});
