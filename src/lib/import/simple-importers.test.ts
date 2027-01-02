import { describe, expect, it, vi } from 'vitest';

import { processAITAFile } from './aita';
import { processJetLogFile } from './jetlog';
import { processTripItFile } from './tripit';

import type { PlatformOptions } from './model';
import type { Aircraft, Airline, Airport } from '#lib/db/types.ts';

vi.mock('$app/state', () => ({
  page: { data: { user: { id: 'me' } } },
}));

const { airports, airlines } = vi.hoisted(() => ({
  airports: {
    CPH: { id: 1, icao: 'EKCH', tz: 'Europe/Copenhagen', lat: 55.6, lon: 12.6 },
    JFK: { id: 2, icao: 'KJFK', tz: 'America/New_York', lat: 40.6, lon: -73.8 },
  } as Record<string, { id: number; icao: string }>,
  airlines: {
    SK: { id: 3, icao: 'SAS' },
    U2: { id: 5, icao: 'EZY' },
    '6E': { id: 6, icao: 'IGO' },
  } as Record<string, { id: number; icao: string }>,
}));
const byIcao = (values: Record<string, { icao: string }>, icao: string) =>
  Object.values(values).find((value) => value.icao === icao) ?? null;

vi.mock('#lib/utils/data/airports/cache.ts', () => ({
  getAirportByIata: async (code: string) => airports[code] ?? null,
  getAirportByIcao: async (code: string) => byIcao(airports, code),
}));
vi.mock('#lib/utils/data/airlines.ts', () => ({
  getAirlineByIata: async (code: string) => airlines[code] ?? null,
  getAirlineByIcao: async (code: string) => byIcao(airlines, code),
}));
vi.mock('#lib/utils/data/aircraft.ts', () => ({
  getAircraftByIcao: async (icao: string) =>
    icao === 'A333' ? { id: 4, icao } : null,
}));

const options: PlatformOptions = {
  filterOwner: false,
  airlineFromFlightNumber: true,
  importMode: 'personal',
};
const mapped: PlatformOptions = {
  ...options,
  airportMapping: { XXX: { id: 9, tz: 'UTC', lat: 0, lon: 0 } as Airport },
  airlineMapping: { ZZ: { id: 8 } as Airline },
};
const empty = {
  departureScheduled: null,
  takeoffActual: null,
  arrivalGate: null,
  aircraftReg: null,
};

const tripIt = [
  'BEGIN:VEVENT',
  'SUMMARY:SK909 CPH to JFK',
  'DTSTART:20250615T102000Z',
  'DTEND:20250615T190500Z',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'SUMMARY:ZZ12 JFK to XXX',
  'DTSTART:20250620T120000Z',
  'DTEND:20250620T140000Z',
  'END:VEVENT',
].join('\n');

const aita = [
  'Ownership.MINE; trip',
  'flights:',
  'ECONOMY (Y);12A;x;SK;909;A333;CPH;JFK;2025-06-15T10:20:00;2025-06-15T19:05:00;2025-06-15T10:20:00;2025-06-15T19:05:00;',
  'BUSINESS (C);None;x;ZZ;12;A333;JFK;XXX;2025-06-20T12:00:00;2025-06-20T14:00:00;2025-06-20T12:00:00;2025-06-20T14:00:00;',
  'hotels:',
].join('\n');

const jetLog = [
  'date,origin,destination,departure_time,arrival_time,arrival_date,seat,ticket_class,purpose,duration,distance,airplane,airline,tail_number,flight_number,notes',
  '2025-06-15,EKCH,KJFK,12:20,15:05,,window,economy,leisure,,,Airbus A330 (A333),SAS,OY-KBO,SK909,Nice',
  '2025-06-20,KJFK,XXX,,,,,,,,,,ZZ,,,',
].join('\n');

describe.each([
  ['TripIt', processTripItFile, tripIt, {}],
  ['App in the Air', processAITAFile, aita, { seatNumber: '12A' }],
  ['JetLog', processJetLogFile, jetLog, { seat: 'window' }],
])('%s', (_, process, file, seat) => {
  it('reads a flight and leaves the rest empty', async () => {
    const { flights } = await process(file, options);

    expect(flights).toHaveLength(2);
    expect(flights[0]).toMatchObject({
      ...empty,
      ...(process === processJetLogFile
        ? { aircraftReg: 'OY-KBO', note: 'Nice', aircraft: { id: 4 } }
        : { aircraft: null, note: null }),
      date: '2025-06-15',
      datePrecision: 'day',
      from: { id: 1 },
      to: { id: 2 },
      airline: { id: 3 },
      flightNumber: 'SK909',
      duration: 31_500,
      passengers: [{ userId: 'me', guestName: null, ...seat }],
    });
    expect(Date.parse(flights[0]!.departure!)).toBe(
      Date.parse('2025-06-15T10:20:00Z'),
    );
    expect(Date.parse(flights[0]!.arrival!)).toBe(
      Date.parse('2025-06-15T19:05:00Z'),
    );
  });

  it('offers codes it does not know for mapping', async () => {
    const { unknowns } = await process(file, options);
    expect(unknowns).toEqual({
      airports: { XXX: [1] },
      airlines: { ZZ: [1] },
      aircraft: {},
    });
  });

  it('uses what the codes were mapped to', async () => {
    const { flights, unknowns } = await process(file, mapped);
    expect(flights[1]).toMatchObject({ to: { id: 9 }, airline: { id: 8 } });
    expect(unknowns).toEqual({ airports: {}, airlines: {}, aircraft: {} });
  });
});

it('holds back a flight whose airport is left blank', async () => {
  const { flights, unknowns } = await processJetLogFile(
    jetLog.replace('KJFK,XXX', 'KJFK,'),
    options,
  );
  expect(flights[1]!.to).toBeNull();
  expect(unknowns.airports).toEqual({ '': [1] });
});

it('offers aircraft JetLog has but AirTrail does not for mapping', async () => {
  const file = jetLog.replace('Airbus A330 (A333)', 'R22');
  const { flights, unknowns } = await processJetLogFile(file, options);
  expect(flights[0]!.aircraft).toBeNull();
  expect(unknowns.aircraft).toEqual({ R22: [0] });

  const resolved = await processJetLogFile(file, {
    ...options,
    aircraftMapping: { R22: { id: 7 } as Aircraft },
  });
  expect(resolved.flights[0]!.aircraft).toEqual({ id: 7 });
  expect(resolved.unknowns.aircraft).toEqual({});
});

describe('airline codes with a digit', () => {
  const tripItWith = (flight: string) => tripIt.replaceAll('SK909', flight);
  const jetLogWith = (flight: string) =>
    jetLog.replace('SAS,OY-KBO,SK909', `,OY-KBO,${flight}`);

  it.each([
    ['TripIt', processTripItFile, tripItWith('U28003'), 5],
    ['TripIt', processTripItFile, tripItWith('U2123'), 5],
    ['TripIt', processTripItFile, tripItWith('6E123'), 6],
    ['JetLog', processJetLogFile, jetLogWith('U28003'), 5],
    ['JetLog', processJetLogFile, jetLogWith('EZY8003'), 5],
    ['JetLog', processJetLogFile, jetLogWith('SK 909'), 3],
  ])('%s finds the airline', async (_, process, file, id) => {
    const { flights } = await process(file, options);
    expect(flights).toHaveLength(2);
    expect(flights[0]!.airline).toMatchObject({ id });
  });

  it('uses the mapping of a code JetLog only has in the flight number', async () => {
    const file = jetLogWith('ZZ12');
    const { unknowns } = await processJetLogFile(file, options);
    expect(unknowns.airlines).toEqual({ ZZ: [0, 1] });

    const { flights } = await processJetLogFile(file, mapped);
    expect(flights[0]!.airline).toEqual({ id: 8 });
  });
});

it('reads an App in the Air flight with a one-digit number', async () => {
  const { flights } = await processAITAFile(
    aita.replace('SK;909', 'SK;8'),
    options,
  );
  expect(flights).toHaveLength(2);
  expect(flights[0]!.flightNumber).toBe('SK8');
});

it('counts a flight from App in the Air whose time does not exist', async () => {
  const broken = aita.replace('2025-06-20T12:00:00', '2025-06-31T12:00:00');
  const { flights, skippedRows } = await processAITAFile(broken, options);
  expect(flights).toHaveLength(1);
  expect(skippedRows).toBe(1);
});
