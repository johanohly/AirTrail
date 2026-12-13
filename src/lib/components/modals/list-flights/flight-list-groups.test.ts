import { describe, expect, it } from 'vitest';

import {
  buildFlightListYears,
  flattenFlightListYears,
  sortByDepartureDesc,
} from './flight-list-groups';

import type { Airport, Flight } from '#lib/db/types.ts';
import { prepareFlightData } from '#lib/utils/index.ts';

const airport = (id: number, tz: string, lat: number, lon: number): Airport =>
  ({ id, tz, lat, lon }) as Airport;

const LHR = airport(1, 'Europe/London', 51.47, -0.4543);
const DXB = airport(2, 'Asia/Dubai', 25.2528, 55.3644);
const SYD = airport(3, 'Australia/Sydney', -33.9461, 151.177);
const LGW = airport(4, 'Europe/London', 51.1481, -0.1903);
const CDG = airport(5, 'Europe/Paris', 49.0128, 2.55);

type FlightInput = {
  id: number;
  from: Airport;
  to: Airport;
  date: string;
  departure: string;
  arrival: string;
};

const flight = ({ id, from, to, date, departure, arrival }: FlightInput) =>
  ({
    id,
    from,
    to,
    date,
    datePrecision: 'day',
    departure,
    arrival,
    duration: null,
    departureScheduled: null,
    arrivalScheduled: null,
    takeoffScheduled: null,
    takeoffActual: null,
    landingScheduled: null,
    landingActual: null,
  }) as Flight;

/** Flights are handed to the list newest first. */
const build = (flights: Flight[], now: string) =>
  buildFlightListYears(prepareFlightData(flights), new Date(now));

const groupedIds = (years: ReturnType<typeof build>) =>
  years.flatMap((year) =>
    year.groups.map((group) => group.flights.map((f) => f.id)),
  );

const unrelatedFlights = (count: number, date: string) =>
  Array.from({ length: count }, (_, index) =>
    flight({
      id: 100 + index,
      from: LHR,
      to: SYD,
      date,
      departure: `${date}T05:00:00.000Z`,
      arrival: `${date}T18:00:00.000Z`,
    }),
  );

// LHR -> DXB -> SYD, connecting in Dubai after a 3h stop.
const dubaiConnection = [
  flight({
    id: 2,
    from: DXB,
    to: SYD,
    date: '2024-03-02',
    departure: '2024-03-02T05:00:00.000Z',
    arrival: '2024-03-02T18:00:00.000Z',
  }),
  flight({
    id: 1,
    from: LHR,
    to: DXB,
    date: '2024-03-01',
    departure: '2024-03-01T20:00:00.000Z',
    arrival: '2024-03-02T02:00:00.000Z',
  }),
];

// SYD -> LGW, then LHR -> DXB: a 3h self-transfer across London.
const londonConnection = [
  flight({
    id: 2,
    from: LHR,
    to: DXB,
    date: '2024-03-02',
    departure: '2024-03-02T01:00:00.000Z',
    arrival: '2024-03-02T12:00:00.000Z',
  }),
  flight({
    id: 1,
    from: SYD,
    to: LGW,
    date: '2024-03-01',
    departure: '2024-03-01T06:00:00.000Z',
    arrival: '2024-03-01T22:00:00.000Z',
  }),
];

describe('sortByDepartureDesc', () => {
  const order = (flights: Flight[]) =>
    sortByDepartureDesc(prepareFlightData(flights)).map((f) => f.id);

  it('orders same-day flights on their scheduled time when none has flown', () => {
    // Upcoming flights only carry scheduled times, so ordering them on the
    // start of their day leaves same-day departures tied.
    const [onward, inbound] = dubaiConnection.map(
      (f) =>
        ({
          ...f,
          departure: null,
          arrival: null,
          departureScheduled: f.departure,
          arrivalScheduled: f.arrival,
          date: '2024-03-02',
        }) as Flight,
    );

    expect(order([inbound!, onward!])).toEqual([2, 1]);
    expect(order([onward!, inbound!])).toEqual([2, 1]);
  });

  it('orders flown flights on their recorded time', () => {
    const [onward, inbound] = dubaiConnection;

    expect(order([inbound!, onward!])).toEqual([2, 1]);
  });

  it('puts flights without a usable date last', () => {
    const undated = {
      ...dubaiConnection[0]!,
      id: 4,
      date: '',
      departure: null,
      arrival: null,
    } as Flight;

    expect(order([undated, ...dubaiConnection])).toEqual([2, 1, 4]);
  });

  const ORD = airport(6, 'America/Chicago', 41.9786, -87.9048);

  const untimed = (
    id: number,
    from: Airport,
    to: Airport,
    date: string,
    datePrecision: Flight['datePrecision'] = 'month',
  ) =>
    ({
      ...flight({ id, from, to, date, departure: '', arrival: '' }),
      datePrecision,
      departure: null,
      arrival: null,
    }) as Flight;

  it('orders flights without a time on the order they were added', () => {
    // Midnight in Chicago is later than midnight in London, which used to
    // put the return leg before the outbound one.
    const outbound = untimed(10, ORD, LHR, '1998-07-01');
    const inbound = untimed(11, LHR, ORD, '1998-07-01');

    expect(order([outbound, inbound])).toEqual([11, 10]);
    expect(order([inbound, outbound])).toEqual([11, 10]);
  });

  it('still orders flights without a time on their date first', () => {
    const july = untimed(10, LHR, ORD, '1998-07-01');
    const augustFirstDay = untimed(11, ORD, LHR, '1998-08-01', 'day');
    const august = untimed(12, LHR, CDG, '1998-08-01');
    const year = untimed(13, CDG, LHR, '1998-01-01', 'year');

    expect(order([year, august, july, augustFirstDay])).toEqual([
      12, 11, 10, 13,
    ]);
  });

  it('places flights without a time at the start of their day', () => {
    const july = untimed(10, LHR, ORD, '1998-07-01');
    const midJuly = flight({
      id: 2,
      from: LHR,
      to: CDG,
      date: '1998-07-15',
      departure: '1998-07-15T08:00:00.000Z',
      arrival: '1998-07-15T09:00:00.000Z',
    });
    const june = flight({
      id: 1,
      from: LHR,
      to: CDG,
      date: '1998-06-20',
      departure: '1998-06-20T08:00:00.000Z',
      arrival: '1998-06-20T09:00:00.000Z',
    });

    expect(order([june, july, midJuly])).toEqual([2, 10, 1]);
  });

  it('keeps an evening flight below flights without a time on the next day', () => {
    const HND = airport(7, 'Asia/Tokyo', 35.5494, 139.7798);
    // Midnight in Tokyo on 1 July is still the evening of 30 June in London.
    const tokyo = untimed(11, HND, ORD, '1998-07-01', 'day');
    const chicago = untimed(10, ORD, LHR, '1998-07-01', 'day');
    const evening = flight({
      id: 1,
      from: LHR,
      to: CDG,
      date: '1998-06-30',
      departure: '1998-06-30T20:00:00.000Z',
      arrival: '1998-06-30T21:00:00.000Z',
    });

    expect(order([evening, chicago, tokyo])).toEqual([11, 10, 1]);
  });

  it('sorts a flight from an unknown timezone without throwing', () => {
    const unknown = airport(8, 'Bogus/Zone', 0, 0);
    const july = untimed(10, unknown, LHR, '1998-07-01');
    const august = untimed(11, LHR, ORD, '1998-08-01');

    expect(order([july, august])).toEqual([11, 10]);
  });
});

describe('buildFlightListYears', () => {
  it('groups legs connected by a layover', () => {
    expect(groupedIds(build(dubaiConnection, '2024-06-01T00:00:00Z'))).toEqual([
      [2, 1],
    ]);
  });

  it('groups legs connected by a transfer to a nearby airport', () => {
    expect(groupedIds(build(londonConnection, '2024-06-01T00:00:00Z'))).toEqual(
      [[2, 1]],
    );
  });

  it('keeps legs apart when the nearby transfer is longer than 12 hours', () => {
    const [onward, inbound] = londonConnection;
    const nextDay = {
      ...onward!,
      departure: '2024-03-02T13:00:00.000Z',
    } as Flight;

    expect(
      groupedIds(build([nextDay, inbound!], '2024-06-01T00:00:00Z')),
    ).toEqual([[2], [1]]);
  });

  it('keeps legs apart when the airports are too far apart to transfer', () => {
    const [onward, inbound] = londonConnection;
    const fromParis = { ...onward!, from: CDG } as Flight;

    expect(
      groupedIds(build([fromParis, inbound!], '2024-06-01T00:00:00Z')),
    ).toEqual([[2], [1]]);
  });

  it('keeps legs apart when the stop is longer than 12 hours', () => {
    const [onward, inbound] = dubaiConnection;
    const later = {
      ...onward!,
      departure: '2024-03-02T15:00:00.000Z',
      arrival: '2024-03-03T04:00:00.000Z',
    } as Flight;

    expect(
      groupedIds(build([later, inbound!], '2024-06-01T00:00:00Z')),
    ).toEqual([[2], [1]]);
  });

  it('keeps legs apart when the second one starts somewhere else', () => {
    const [onward, inbound] = dubaiConnection;
    const elsewhere = { ...onward!, from: SYD, to: DXB } as Flight;

    expect(
      groupedIds(build([elsewhere, inbound!], '2024-06-01T00:00:00Z')),
    ).toEqual([[2], [1]]);
  });

  it('does not group flights that have no times to compare', () => {
    const untimed = dubaiConnection.map(
      (f) => ({ ...f, departure: null, arrival: null }) as Flight,
    );

    expect(groupedIds(build(untimed, '2024-06-01T00:00:00Z'))).toEqual([
      [2],
      [1],
    ]);
  });

  it('marks the first flown flight below the upcoming ones', () => {
    const years = build(dubaiConnection, '2024-03-02T10:00:00Z');

    // The Dubai stop is over, so the onward leg is still upcoming while the
    // inbound one has landed: the run is cut at the boundary.
    expect(groupedIds(years)).toEqual([[2], [1]]);
    expect(years[0]!.groups.map((group) => group.startsPastSection)).toEqual([
      false,
      true,
    ]);
  });

  it('keeps a scheduled flight upcoming until its effective arrival', () => {
    const [onward, inbound] = dubaiConnection;
    const scheduledOnward = {
      ...onward!,
      departure: null,
      arrival: null,
      departureScheduled: onward!.departure,
      arrivalScheduled: onward!.arrival,
    } as Flight;

    const years = build([scheduledOnward, inbound!], '2024-03-02T10:00:00Z');

    expect(groupedIds(years)).toEqual([[2], [1]]);
    expect(years[0]!.groups.map((group) => group.startsPastSection)).toEqual([
      false,
      true,
    ]);
  });

  it('keeps a flight without times above the boundary on its own day', () => {
    const [onward, inbound] = dubaiConnection;
    const today = { ...onward!, departure: null, arrival: null } as Flight;

    // 23:00 in Dubai, where the onward leg leaves from.
    const years = build([today, inbound!], '2024-03-02T19:00:00Z');

    expect(groupedIds(years)).toEqual([[2], [1]]);
    expect(years[0]!.groups.map((group) => group.startsPastSection)).toEqual([
      false,
      true,
    ]);
  });

  it('marks the boundary on the first group of an older year', () => {
    const [onward] = dubaiConnection;
    const upcoming = {
      ...onward!,
      id: 3,
      date: '2025-01-10',
      departure: '2025-01-10T05:00:00.000Z',
      arrival: '2025-01-10T18:00:00.000Z',
    } as Flight;

    const years = build([upcoming, ...dubaiConnection], '2024-06-01T00:00:00Z');

    expect(years.map((year) => year.year)).toEqual([2025, 2024]);
    expect(years[0]!.groups[0]!.startsPastSection).toBe(false);
    expect(years[1]!.groups[0]!.startsPastSection).toBe(true);
  });

  it('leaves the boundary unmarked when every flight has been flown', () => {
    const years = build(dubaiConnection, '2024-06-01T00:00:00Z');

    expect(
      years.flatMap((year) =>
        year.groups.map((group) => group.startsPastSection),
      ),
    ).toEqual([false]);
  });

  it('sorts undated flights into their own trailing year', () => {
    const undated = {
      ...dubaiConnection[0]!,
      id: 4,
      date: '',
      departure: null,
      arrival: null,
    } as Flight;

    const years = build([...dubaiConnection, undated], '2024-06-01T00:00:00Z');

    expect(years.map((year) => year.year)).toEqual([2024, 0]);
    expect(groupedIds(years)).toEqual([[2, 1], [4]]);
  });
});

describe('flattenFlightListYears', () => {
  it('marks the first block of each year and counts its flights', () => {
    const years = build(
      [...unrelatedFlights(2, '2025-03-03'), ...dubaiConnection],
      '2026-06-01T00:00:00Z',
    );

    const { blocks, years: summaries } = flattenFlightListYears(years);

    expect(blocks.map((block) => [block.year, block.startsYear])).toEqual([
      [2025, true],
      [2025, false],
      [2024, true],
    ]);
    expect(summaries).toEqual([
      { year: 2025, flights: 2, firstBlock: 0 },
      { year: 2024, flights: 2, firstBlock: 2 },
    ]);
  });

  it('keeps the past divider on its block', () => {
    const [, pastFlight] = dubaiConnection;
    const years = build(
      [...unrelatedFlights(2, '2025-03-03'), pastFlight!],
      '2024-06-01T00:00:00Z',
    );

    const { blocks } = flattenFlightListYears(years);

    expect(blocks.map((block) => block.startsPastSection)).toEqual([
      false,
      false,
      true,
    ]);
  });
});
