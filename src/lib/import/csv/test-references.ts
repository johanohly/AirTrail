import type { Aircraft, Airline, Airport } from '#lib/db/types.ts';

/* Stand-ins for the lookups in AirTrail's database, for the tests here. */

const airport = (
  id: number,
  iata: string | null,
  icao: string,
  name: string,
  tz: string,
  [lat, lon]: [number, number],
  municipality: string | null = null,
) => ({ id, iata, icao, name, tz, lat, lon, municipality }) as Airport;

const AIRPORTS = [
  airport(1, 'ZRH', 'LSZH', 'Zürich Airport', 'Europe/Zurich', [47.5, 8.5]),
  airport(
    2,
    'LHR',
    'EGLL',
    'London Heathrow Airport',
    'Europe/London',
    [51.5, -0.5],
  ),
  airport(
    3,
    'JFK',
    'KJFK',
    'John F Kennedy International Airport',
    'America/New_York',
    [40.6, -73.8],
    'New York',
  ),
  airport(
    4,
    'SAN',
    'KSAN',
    'San Diego International Airport', //
    'America/Los_Angeles',
    [32.7, -117.2],
    'San Diego',
  ),
  airport(
    5,
    null,
    'LSZB',
    'Bern Airport',
    'Europe/Zurich',
    [46.9, 7.5],
    'Bern',
  ),
  airport(
    6,
    null,
    'LIMA',
    'Torino-Aeritalia Airport',
    'Europe/Rome',
    [45, 7.6],
  ),
  airport(
    7,
    'USA',
    'KUSA',
    'Concord-Padgett Regional Airport', //
    'America/New_York',
    [35.4, -80.7],
    'Concord',
  ),
  airport(
    8,
    'NRT',
    'RJAA',
    'Narita International Airport',
    'Asia/Tokyo',
    [35.8, 140.4],
  ),
  airport(9, null, 'US-0123', 'Ranch Strip', 'America/Denver', [40, -105]),
];
const AIRLINES = [
  { id: 1, iata: 'LX', icao: 'SWR', name: 'Swiss International Air Lines' },
  { id: 2, iata: 'U2', icao: 'EZY', name: 'easyJet' },
] as Airline[];
const AIRCRAFT = [
  { id: 1, icao: 'C172', name: 'Cessna 172 Skyhawk' },
  { id: 2, icao: 'A320', name: 'Airbus A320' },
] as Aircraft[];

const by =
  <Value>(values: readonly Value[], key: (value: Value) => string | null) =>
  (text: string): Promise<Value | null> =>
    Promise.resolve(
      values.find(
        (value) => key(value)?.toLowerCase() === text.toLowerCase(),
      ) ?? null,
    );

export const getAirportByIata = by(AIRPORTS, ({ iata }) => iata);
export const getAirportByIcao = by(AIRPORTS, ({ icao }) => icao);
export const getAirlineByIata = by(AIRLINES, ({ iata }) => iata);
export const getAirlineByIcao = by(AIRLINES, ({ icao }) => icao);
export const getAirlineByName = by(AIRLINES, ({ name }) => name);
export const getAircraftByIcao = by(AIRCRAFT, ({ icao }) => icao);
export const getAircraftByName = by(AIRCRAFT, ({ name }) => name);
