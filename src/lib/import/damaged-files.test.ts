import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { PlatformOptions } from './model';

import { importedFlightSchema } from '#lib/zod/imported-flight.ts';

vi.mock('$app/state', () => ({
  page: { data: { user: { id: 'me', username: 'me' } } },
}));
const everyAirport = vi.hoisted(() => async (code: string) => ({
  id: code.charCodeAt(0),
  tz: 'UTC',
  lat: 0,
  lon: code.charCodeAt(0) % 90,
}));
vi.mock('#lib/utils/data/airports/cache.ts', () => ({
  getAirportByIata: everyAirport,
  getAirportByIcao: everyAirport,
}));
vi.mock('#lib/utils/data/airlines.ts', () => ({
  getAirlineByIata: async () => null,
  getAirlineByIcao: async () => null,
  getAirlineByName: async () => null,
  getAirlineByCodes: async () => null,
}));
vi.mock('#lib/utils/data/aircraft.ts', () => ({
  getAircraftByIcao: async () => null,
  getAircraftByName: async () => null,
}));

const { processFile } = await import('./index');

const options: PlatformOptions = {
  filterOwner: false,
  airlineFromFlightNumber: false,
  importMode: 'personal',
};
/** How many flights can be saved, and how many are named as a problem. */
const read = async (
  source: Parameters<typeof processFile>[1],
  content: string,
) => {
  const { flights, skippedRows = 0 } = await processFile(
    content,
    source,
    options,
  );
  // The server names a flight on a day that doesn't exist.
  const good = flights.filter(
    (flight) => importedFlightSchema.safeParse(flight).success,
  ).length;
  return { good, named: flights.length - good + skippedRows };
};

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

const JETLOG =
  'date,origin,destination,departure_time,arrival_time,arrival_date,seat,ticket_class,purpose,duration,distance,airplane,airline,tail_number,flight_number,notes';
const FR24 =
  'Date,Flight number,From,To,Dep time,Arr time,Duration,Airline,Aircraft,Registration,Seat number,Seat type,Flight class,Flight reason,Note';
const event = (summary: string, start: string, end: string) =>
  ['BEGIN:VEVENT', summary, start, end, 'END:VEVENT'].join('\r\n');
const calendar = (...events: string[]) =>
  ['BEGIN:VCALENDAR', ...events, 'END:VCALENDAR'].join('\r\n');
const TRIP = event(
  'SUMMARY:SK909 CPH to EWR',
  'DTSTART:20240501T100000Z',
  'DTEND:20240501T180000Z',
);
const aitaFlight = (day: string) =>
  `ECONOMY (Y);12A;x;SK;909;A333;CPH;JFK;${day}T10:20:00;${day}T19:05:00;${day}T10:20:00;${day}T19:05:00;`;
const aitaTrip = (...flights: string[]) =>
  ['Ownership.MINE; trip', 'flights:', ...flights].join('\n');

describe('one impossible date or time', () => {
  it.each([
    [
      'jetlog',
      [
        JETLOG,
        '2024-02-01,EKCH,EGLL,10:00,12:00,,,,,,,,,,,',
        '2024-02-31,EKCH,EGLL,10:00,12:00,,,,,,,,,,,',
        '2024-02-02,EKCH,EGLL,99:00,12:00,,,,,,,,,,,',
      ].join('\n'),
      2,
    ],
    [
      'fr24',
      [
        FR24,
        '2024-01-01,SK1,Kastrup (CPH/EKCH),London (LHR/EGLL),10:00:00,11:00:00,02:00:00,,,,,,,,',
        '2024-01-02,SK1,Kastrup (CPH/EKCH),London (LHR/EGLL),99:00:00,11:00:00,02:00:00,,,,,,,,',
      ].join('\n'),
      1,
    ],
    [
      'logmytrip',
      [
        'Operated as,Marketed as,Departure airport,Arrival airport,Departure time,Arrival time',
        'SK1,,Kastrup (CPH/EKCH),London (LHR/EGLL),2024-02-01 10:30:00,2024-02-01 12:30:00',
        'SK1,,Kastrup (CPH/EKCH),London (LHR/EGLL),2024-02-31 10:30:00,2024-02-31 12:30:00',
      ].join('\n'),
      1,
    ],
    [
      'jetlovers',
      [
        'id,date,from,to,miles,airline,flightnum,aircraft,aircraft_reg,class,reason,seat_type,seat',
        '1,2024-02-01,CPH,LHR,,,SK1,,,,,,',
        '2,2024-02-31,CPH,LHR,,,SK1,,,,,,',
      ].join('\n'),
      1,
    ],
    [
      'byair',
      [
        'Flight Code,Departure Airport Code,Arrival Airport Code,Booking Code,Seat Number,Seat Type,Seat Class,Purpose,Notes,Ownership,byAir Flight ID,byAir Codeshare ID,Flight Date,Departure Time,Arrival Time',
        'SK1,CPH,LHR,,,,,,,mine,,,2024-02-01,10:00,12:00',
        'SK1,CPH,LHR,,,,,,,mine,,,2024-02-31,10:00,12:00',
      ].join('\n'),
      1,
    ],
    [
      'aita',
      `${aitaTrip(aitaFlight('2024-05-01'), aitaFlight('2024-05-32'))}\nhotels:`,
      1,
    ],
    [
      'tripit',
      calendar(
        TRIP,
        TRIP.replaceAll('20240501', '20240231').replace('T10', 'T99'),
      ),
      1,
    ],
  ] as const)(
    'leaves the other flights of %s readable',
    async (source, content, named) => {
      expect(await read(source, content)).toEqual({ good: 1, named });
    },
  );
});

describe('a file that is cut off', () => {
  it('names the flight that App in the Air did not finish', async () => {
    const whole = aitaTrip(aitaFlight('2024-05-01'), aitaFlight('2024-05-02'));
    expect(await read('aita', whole)).toEqual({ good: 2, named: 0 });
    expect(await read('aita', whole.slice(0, -30))).toEqual({
      good: 1,
      named: 1,
    });
  });

  it('keeps the trips of App in the Air apart when one has no end', async () => {
    const trips = [
      aitaTrip(aitaFlight('2024-05-01')),
      `${aitaTrip(aitaFlight('2024-05-02'))}\nhotels:`,
    ].join('\n');
    expect(await read('aita', trips)).toEqual({ good: 2, named: 0 });
  });

  it('finds nothing wrong with a trip that only has a hotel', async () => {
    const hotelOnly = 'Ownership.MINE; trip\nflights:\nhotels:\nHilton;Oslo';
    const trips = `${hotelOnly}\n${aitaTrip(aitaFlight('2024-05-01'))}\nhotels:`;
    expect(await read('aita', trips)).toEqual({ good: 1, named: 0 });
    // And the same with the line endings of Windows.
    expect(await read('aita', trips.replaceAll('\n', '\r\n'))).toEqual({
      good: 1,
      named: 0,
    });
  });

  it('names the flight that a calendar did not finish, wherever it ends', async () => {
    const whole = `${calendar(TRIP).slice(0, -'END:VCALENDAR'.length)}${TRIP}`;
    const start = whole.lastIndexOf('SUMMARY');
    const end = whole.length - 'END:VEVENT'.length;
    for (let at = start; at <= end; at++)
      expect(
        await read('tripit', whole.slice(0, at)),
        whole.slice(start, at),
      ).toEqual({
        good: 1,
        named: 1,
      });
  });

  it('says nothing of other events that a calendar did not finish', async () => {
    const hotel = calendar(TRIP, 'BEGIN:VEVENT\r\nSUMMARY:Hotel in Newark\r\n');
    const cut = hotel.replace('\r\nEND:VCALENDAR', '');
    expect(await read('tripit', cut)).toEqual({ good: 1, named: 0 });
  });
});

it('names a flight in a calendar without its times', async () => {
  const noEnd = TRIP.replace(/DTEND.*\r\n/, '');
  expect(await read('tripit', calendar(TRIP, noEnd))).toEqual({
    good: 1,
    named: 1,
  });
});

describe('someone who is an account and a guest of the same name', () => {
  const seat = { seat: null, seatNumber: null, seatClass: null };
  const users = [
    { id: 'a', username: 'me', displayName: 'Me' },
    { id: 'b', username: 'anna', displayName: 'Anna' },
  ];
  const people = [
    { ...seat, userId: 'a', guestName: null },
    { ...seat, userId: 'b', guestName: null, seat: 'window' },
    { ...seat, userId: null, guestName: 'Anna', seatNumber: '12A' },
  ];
  const flight = {
    date: '2024-05-01',
    from: { code: 'EKCH' },
    to: { code: 'EGLL' },
    departure: null,
    arrival: null,
    duration: null,
    flightNumber: null,
    airline: null,
    aircraft: null,
    aircraftReg: null,
    note: null,
  };

  it.each([
    ['a backup', { ...flight, passengers: people }],
    [
      'a backup from before v3',
      { ...flight, flightReason: null, seats: people },
    ],
  ])('is on the flight of %s once, with everything known', async (_, one) => {
    const content = JSON.stringify({ users, flights: [one] });
    const { flights } = await processFile(content, 'airtrail', options);
    expect(flights[0]!.passengers).toMatchObject([
      { userId: 'me' },
      { guestName: 'Anna', seat: 'window', seatNumber: '12A' },
    ]);
    expect(flights[0]!.passengers).toHaveLength(2);
  });
});
