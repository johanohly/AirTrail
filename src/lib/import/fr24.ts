import { tz } from '@date-fns/tz/tz';
import { addDays, addSeconds, isBefore } from 'date-fns';
import { z } from 'zod';

import { page } from '$app/state';
import type {
  CreateFlight,
  FlightDatePrecision,
  FlightPassenger,
} from '#lib/db/types.ts';
import { getAirlineMappingKey } from '#lib/import/airline-mapping.ts';
import type { PlatformOptions } from '#lib/import/model.ts';
import { parseCsv } from '#lib/utils/index.ts';
import { getAircraftByIcao } from '#lib/utils/data/aircraft.ts';
import { getAirlineByCodes } from '#lib/utils/data/airlines.ts';
import { getAirportByIcao } from '#lib/utils/data/airports/cache.ts';
import { parseLocalISO, toUtc } from '#lib/utils/datetime/index.ts';
import type { BuiltinFlightReason } from '#lib/utils/flight-reasons.ts';

const FR24_AIRPORT_REGEX = /\(([a-zA-Z0-9]{3})\/(?<ICAO>[a-zA-Z]{4})\)/;
const FR24_SEAT_TYPE_MAP: Record<string, FlightPassenger['seat']> = {
  '1': 'window',
  '2': 'middle',
  '3': 'aisle',
};
const FR24_FLIGHT_CLASS_MAP: Record<string, FlightPassenger['seatClass']> = {
  '1': 'economy',
  '2': 'business',
  '3': 'first',
  '4': 'economy+',
  '5': 'private',
};
const FR24_FLIGHT_REASON_MAP: Record<string, BuiltinFlightReason | null> = {
  '1': 'leisure',
  '2': 'business',
  '3': 'crew',
  '4': 'other',
};

const nullTransformer = (v: string) => (v === '' ? null : v);
const FR24_DATE_REGEX =
  /^(?<year>\d{4})(?:-(?<month>\d{2})(?:-(?<day>\d{2}))?)?$/;
const isValidFR24Date = (date: string) => {
  const match = FR24_DATE_REGEX.exec(date);
  if (!match?.groups) {
    return false;
  }

  const year = Number(match.groups.year);
  const month = match.groups.month ? Number(match.groups.month) : null;
  const day = match.groups.day ? Number(match.groups.day) : null;

  if (month === null) {
    return true;
  }

  if (month < 1 || month > 12) {
    return false;
  }

  if (day === null) {
    return true;
  }

  const lastDayOfMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return day >= 1 && day <= lastDayOfMonth;
};

const FR24Flight = z.object({
  date: z.string().refine(isValidFR24Date, 'Invalid FR24 date'),
  flight_number: z.string().transform(nullTransformer),
  from: z.string(),
  to: z.string(),
  dep_time: z
    .string()
    .regex(/^\d{2}:\d{2}:\d{2}$/)
    .nullable(),
  arr_time: z
    .string()
    .regex(/^\d{2}:\d{2}:\d{2}$/)
    .nullable(),
  duration: z.string().regex(/^\d{2}:\d{2}:\d{2}$/),
  airline: z.string().transform((v) => (v === ' (/)' ? null : v)),
  aircraft: z.string().transform((v) => (v === ' ()' ? null : v)),
  registration: z.string().transform(nullTransformer),
  seat_number: z.string().transform(nullTransformer),
  seat_type: z.string().transform(nullTransformer),
  flight_class: z.string().transform(nullTransformer),
  flight_reason: z.string().transform(nullTransformer),
  note: z.string().transform(nullTransformer),
});

const extractAirportICAO = (airport: string) => {
  const match = FR24_AIRPORT_REGEX.exec(airport);
  if (!match) {
    console.error(`Failed to extract ICAO code from airport: ${airport}`);
    return null;
  }

  return match.groups?.ICAO;
};

const AIRLINE_REGEX =
  /(?<name>.*) \((?<IATA>[0-9A-Z]{0,2})\/(?<ICAO>[a-zA-Z]{3})\)/;
const extractAirline = (airline: string) => {
  const match = AIRLINE_REGEX.exec(airline);
  if (!match?.groups?.ICAO) {
    console.error(`Failed to extract ICAO code from airline: ${airline}`);
    return null;
  }

  return {
    icao: match.groups.ICAO,
    iata: match.groups.IATA || null,
    name: match.groups.name ?? null,
  };
};

const AIRCRAFT_REGEX = /(.*) \((?<ICAO>[A-Z0-9-]{1,4})\)/;
const extractAircraftICAO = (aircraft: string) => {
  const match = AIRCRAFT_REGEX.exec(aircraft);
  if (!match) {
    console.error(`Failed to extract ICAO code from aircraft: ${aircraft}`);
    return null;
  }

  return match.groups?.ICAO ?? null;
};

const normalizeFR24Date = (
  date: string,
): { date: string; datePrecision: FlightDatePrecision } => {
  const [year, month, day] = date.split('-');

  if (day) {
    return { date, datePrecision: 'day' };
  }

  if (month) {
    return {
      date: `${year}-${month}-01`,
      datePrecision: 'month',
    };
  }

  return {
    date: `${year}-01-01`,
    datePrecision: 'year',
  };
};

export const processFR24File = async (
  content: string,
  options: PlatformOptions,
) => {
  const { rows: data, skipped } = parseCsv(content, FR24Flight);

  const userId = page.data.user?.id;
  if (!userId) {
    throw new Error('User not found');
  }

  const flights: CreateFlight[] = [];
  const unknownAirports: Record<string, number[]> = {};
  const unknownAirlines: Record<string, number[]> = {};
  const unknownAircraft: Record<string, number[]> = {};
  let droppedRows = 0;
  for (const row of data) {
    const normalizedDate = normalizeFR24Date(row.date);
    const fromCode = extractAirportICAO(row.from);
    const toCode = extractAirportICAO(row.to);
    if (!fromCode || !toCode) {
      droppedRows++;
      continue;
    }

    const mappedFrom = options.airportMapping?.[fromCode];
    const mappedTo = options.airportMapping?.[toCode];
    const from = mappedFrom ?? (await getAirportByIcao(fromCode));
    const to = mappedTo ?? (await getAirportByIcao(toCode));

    if (
      normalizedDate.datePrecision !== 'day' ||
      (row.dep_time === '00:00:00' && row.arr_time === '00:00:00')
    ) {
      row.dep_time = null;
      row.arr_time = null;
    }

    const duration = row.duration
      .split(':')
      .reduce(
        (acc, val, idx) => acc + parseInt(val) * Math.pow(60, 2 - idx),
        0,
      );

    const departure = row.dep_time
      ? toUtc(
          parseLocalISO(
            `${normalizedDate.date}T${row.dep_time}`,
            from?.tz || 'UTC',
          ),
        )
      : null;
    // FR24 exports an arrival time left empty as 00:00:00, so a lone
    // midnight arrival is derived from the duration instead of being
    // taken literally
    let arrival =
      row.arr_time && row.arr_time !== '00:00:00'
        ? toUtc(
            parseLocalISO(
              `${normalizedDate.date}T${row.arr_time}`,
              to?.tz || 'UTC',
            ),
          )
        : null;
    if (!arrival && departure && duration > 0) {
      arrival = addSeconds(departure, duration, { in: tz('UTC') });
    }
    while (departure && arrival && isBefore(arrival, departure)) {
      // arrival is before departure in UTC, so it must be on a later day
      arrival = addDays(arrival, 1, { in: tz('UTC') });
    }

    const seatType = FR24_SEAT_TYPE_MAP?.[row.seat_type ?? 'noop'] ?? null;
    const seatClass =
      FR24_FLIGHT_CLASS_MAP?.[row.flight_class ?? 'noop'] ?? null;
    const flightReason =
      FR24_FLIGHT_REASON_MAP?.[row.flight_reason ?? 'noop'] ?? null;

    const airlineCodes = row.airline ? extractAirline(row.airline) : null;
    const airlineKey = airlineCodes ? getAirlineMappingKey(airlineCodes) : null;
    const mappedAirline = airlineKey
      ? options.airlineMapping?.[airlineKey]
      : undefined;
    const airline =
      mappedAirline ||
      (airlineCodes
        ? await getAirlineByCodes(
            airlineCodes.icao,
            airlineCodes.iata,
            airlineCodes.name,
          )
        : null);

    const rawAircraft = row.aircraft ? extractAircraftICAO(row.aircraft) : null;
    const mappedAircraft = rawAircraft
      ? options.aircraftMapping?.[rawAircraft]
      : undefined;
    const aircraft =
      mappedAircraft ||
      (rawAircraft ? (await getAircraftByIcao(rawAircraft)) || null : null);

    const flightIndex = flights.length;

    if (!from) {
      if (!unknownAirports[fromCode]) unknownAirports[fromCode] = [];
      unknownAirports[fromCode].push(flightIndex);
    }
    if (!to) {
      if (!unknownAirports[toCode]) unknownAirports[toCode] = [];
      unknownAirports[toCode].push(flightIndex);
    }
    if (!airline && airlineKey) {
      if (!unknownAirlines[airlineKey]) unknownAirlines[airlineKey] = [];
      unknownAirlines[airlineKey].push(flightIndex);
    }
    if (!aircraft && rawAircraft) {
      if (!unknownAircraft[rawAircraft]) unknownAircraft[rawAircraft] = [];
      unknownAircraft[rawAircraft].push(flightIndex);
    }

    flights.push({
      date: normalizedDate.date,
      from: from || null,
      to: to || null,
      departure: departure ? departure.toISOString() : null,
      arrival: arrival ? arrival.toISOString() : null,
      departureScheduled: null,
      arrivalScheduled: null,
      takeoffScheduled: null,
      takeoffActual: null,
      landingScheduled: null,
      landingActual: null,
      datePrecision: normalizedDate.datePrecision,
      departureTerminal: null,
      departureGate: null,
      arrivalTerminal: null,
      arrivalGate: null,
      duration,
      note: row.note,
      aircraft,
      aircraftReg: row.registration,
      airline,
      flightNumber: row.flight_number,
      passengers: [
        {
          userId,
          seat: seatType,
          seatNumber: row.seat_number,
          seatClass,
          guestName: null,
          flightReason,
        },
      ],
    });
  }

  return {
    flights,
    unknowns: {
      airports: unknownAirports,
      airlines: unknownAirlines,
      aircraft: unknownAircraft,
    },
    exportedUsers: [],
    skippedRows: skipped.length + droppedRows,
  };
};
