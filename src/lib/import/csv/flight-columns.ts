import { COLUMN_NAMES } from './column-names';

import {
  AIRPORT_DETAIL_NAMES,
  airportDetailLabel,
  type AirportDetailName,
} from '#lib/flight/fields.ts';

export const COLUMN_GROUPS = [
  'Date and time',
  'Route',
  'Flight',
  'You on this flight',
  'Airport details',
] as const;
type ColumnGroup = (typeof COLUMN_GROUPS)[number];

/** What the values of a column look like, to tell columns apart. */
export type ColumnKind =
  | 'date'
  | 'day'
  | 'month'
  | 'year'
  | 'time'
  | 'duration'
  | 'place'
  | 'seatType'
  | 'text';

/** A time of the flight, dated by the flight date or the arrival date. */
export const TIME_COLUMNS = {
  departure: 'departure',
  arrival: 'arrival',
  departureScheduled: 'departure',
  arrivalScheduled: 'arrival',
  takeoffScheduled: 'departure',
  takeoffActual: 'departure',
  landingScheduled: 'arrival',
  landingActual: 'arrival',
} as const;
export type TimeColumnId = keyof typeof TIME_COLUMNS;

export type FlightColumnId = keyof typeof COLUMN_NAMES | AirportDetailName;

type FlightColumn = {
  id: FlightColumnId;
  label: string;
  group: ColumnGroup;
  kind: ColumnKind;
  names: readonly string[];
};

/** Left out of the template, where another column says the same. */
export const ALTERNATIVE_COLUMNS: readonly FlightColumnId[] = [
  'day',
  'month',
  'year',
  'route',
];

const group = (
  name: ColumnGroup,
  columns: [keyof typeof COLUMN_NAMES, ColumnKind, string][],
): FlightColumn[] =>
  columns.map(([id, kind, label]) => ({
    id,
    kind,
    label,
    group: name,
    names: COLUMN_NAMES[id].split('|'),
  }));

/* Where two columns go by the same name, the first one that the values fit is meant. */
export const FLIGHT_COLUMNS: readonly FlightColumn[] = [
  ...group('Date and time', [
    ['date', 'date', 'Flight date'],
    ['day', 'day', 'Day of the date'],
    ['month', 'month', 'Month of the date'],
    ['year', 'year', 'Year of the date'],
    ['departure', 'time', 'Departure time'],
    ['arrival', 'time', 'Arrival time'],
    ['arrivalDate', 'date', 'Arrival date'],
    ['duration', 'duration', 'Flight duration'],
    ['departureScheduled', 'time', 'Scheduled departure'],
    ['arrivalScheduled', 'time', 'Scheduled arrival'],
    ['takeoffActual', 'time', 'Actual takeoff'],
    ['landingActual', 'time', 'Actual landing'],
    ['takeoffScheduled', 'time', 'Scheduled takeoff'],
    ['landingScheduled', 'time', 'Scheduled landing'],
  ]),
  ...group('Route', [
    ['from', 'place', 'Departure airport'],
    ['to', 'place', 'Arrival airport'],
    ['route', 'place', 'Both airports in one column'],
  ]),
  ...group('Flight', [
    ['flightNumber', 'text', 'Flight number'],
    ['airline', 'text', 'Airline'],
    ['aircraft', 'text', 'Aircraft type'],
    ['aircraftReg', 'text', 'Registration'],
    ['note', 'text', 'Note'],
  ]),
  ...group('You on this flight', [
    ['seatClass', 'text', 'Seat class'],
    ['seat', 'seatType', 'Seat type'],
    ['seatNumber', 'text', 'Seat number'],
    ['flightReason', 'text', 'Reason'],
  ]),
  ...AIRPORT_DETAIL_NAMES.map((id): FlightColumn => ({
    id,
    kind: 'text',
    label: airportDetailLabel(id),
    group: 'Airport details',
    names: [
      airportDetailLabel(id)
        .toLowerCase()
        .replace('departure', 'dep')
        .replace('arrival', 'arr'),
    ],
  })),
];

const COLUMNS_BY_ID = new Map<string, FlightColumn>(
  FLIGHT_COLUMNS.map((column) => [column.id, column]),
);

export const flightColumn = (id: FlightColumnId) => COLUMNS_BY_ID.get(id)!;

export const isFlightColumnId = (id: string): id is FlightColumnId =>
  COLUMNS_BY_ID.has(id);
