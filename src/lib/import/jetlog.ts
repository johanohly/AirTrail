import { tz } from '@date-fns/tz';
import { addDays, differenceInSeconds, isBefore } from 'date-fns';
import { z } from 'zod';

import type { FlightPassenger } from '#lib/db/types.ts';
import { airlineCodeOf } from '#lib/import/airline-mapping.ts';
import {
  createFlightCollector,
  findMapped,
} from '#lib/import/flight-collector.ts';
import type { PlatformOptions } from '#lib/import/model.ts';
import { distanceBetween, parseCsv } from '#lib/utils/index.ts';
import { getAircraftByIcao } from '#lib/utils/data/aircraft.ts';
import {
  getAirlineByIata,
  getAirlineByIcao,
} from '#lib/utils/data/airlines.ts';
import { getAirportByIcao } from '#lib/utils/data/airports/cache.ts';
import {
  estimateFlightDuration,
  parseLocalISO,
  toUtc,
} from '#lib/utils/datetime/index.ts';
import type { BuiltinFlightReason } from '#lib/flight/reasons.ts';

const nullTransformer = (v: string) => (v === '' ? null : v);
const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
const optionalTimePrimitive = z
  .string()
  .refine((v) => v === '' || /^\d{2}:\d{2}$/.exec(v), {
    message: 'Invalid time format',
  })
  .transform(nullTransformer);
const optionalDatePrimitive = z
  .string()
  .refine((v) => v === '' || dateRegex.exec(v), {
    message: 'Invalid date format',
  })
  .transform(nullTransformer);

const JetLogFlight = z.object({
  date: z.string().regex(dateRegex),
  origin: z.string(),
  destination: z.string(),
  departure_time: optionalTimePrimitive,
  arrival_time: optionalTimePrimitive,
  arrival_date: optionalDatePrimitive,
  seat: z.enum(['window', 'middle', 'aisle', '']).transform(nullTransformer),
  ticket_class: z
    .enum(['economy', 'economy+', 'business', 'first', 'private', ''])
    .transform(nullTransformer),
  purpose: z
    .enum(['leisure', 'business', 'crew', 'other', ''])
    .transform(nullTransformer),
  duration: z.string().transform(nullTransformer),
  distance: z.string().transform(nullTransformer),
  airplane: z.string().transform(nullTransformer),
  airline: z.string().transform(nullTransformer),
  tail_number: z.string().transform(nullTransformer),
  flight_number: z.string().transform(nullTransformer),
  notes: z.string().transform(nullTransformer),
});

export const processJetLogFile = async (
  input: string,
  options: PlatformOptions,
) => {
  const { rows: data, skipped } = parseCsv(input, JetLogFlight);
  const collector = createFlightCollector();

  for (const row of data) {
    const from = await findMapped(
      options.airportMapping,
      row.origin,
      getAirportByIcao,
    );
    const to = await findMapped(
      options.airportMapping,
      row.destination,
      getAirportByIcao,
    );

    const departure = row.departure_time
      ? toUtc(
          parseLocalISO(`${row.date}T${row.departure_time}`, from?.tz ?? 'UTC'),
        )
      : null;
    let arrival =
      row.arrival_time && row.arrival_date
        ? toUtc(
            parseLocalISO(
              `${row.arrival_date}T${row.arrival_time}`,
              to?.tz ?? 'UTC',
            ),
          )
        : row.arrival_time
          ? toUtc(
              parseLocalISO(`${row.date}T${row.arrival_time}`, to?.tz ?? 'UTC'),
            )
          : null;

    // If arrival time appears to be before departure time (e.g., overnight flight or large timezone difference),
    // keep adding days until arrival is after departure.
    while (departure && arrival && isBefore(arrival, departure)) {
      arrival = addDays(arrival, 1, { in: tz('UTC') });
    }

    // We ignore the duration provided by JetLog and calculate it ourselves, as theirs is at best just as good as our calculation
    const duration =
      departure && arrival
        ? differenceInSeconds(arrival, departure)
        : from && to
          ? estimateFlightDuration(
              distanceBetween([from.lon, from.lat], [to.lon, to.lat]) / 1000,
            )
          : null;

    const seatClass = row.ticket_class ?? null;

    let airlineCode: string | undefined;
    const mappedAirline = row.airline
      ? options.airlineMapping?.[row.airline.trim().toUpperCase()]
      : undefined;
    let airline = mappedAirline || null;

    if (!airline && row.airline) {
      airlineCode = row.airline.trim().toUpperCase();
      airline = (await getAirlineByIcao(airlineCode)) ?? null;
    }

    if (!airline && options.airlineFromFlightNumber) {
      const flightNumberCode = airlineCodeOf(row.flight_number);
      if (flightNumberCode) {
        airlineCode = flightNumberCode;
        airline = await findMapped(
          options.airlineMapping,
          flightNumberCode,
          async (code) =>
            (await getAirlineByIata(code)) ?? (await getAirlineByIcao(code)),
        );
      }
    }

    const aircraftCode = row.airplane?.match(/\((.{4})\)/)?.[1] ?? row.airplane;
    const aircraft = await findMapped(
      options.aircraftMapping,
      aircraftCode,
      getAircraftByIcao,
    );

    collector.add(
      {
        date: row.date,
        from,
        to,
        departure,
        arrival,
        duration,
        flightNumber: row.flight_number
          ? row.flight_number.substring(0, 10) // limit to 10 characters
          : null,
        note: row.notes,
        airline,
        aircraft,
        aircraftReg: row.tail_number ? row.tail_number.substring(0, 10) : null,
        passenger: {
          seat: row.seat as FlightPassenger['seat'],
          seatClass: seatClass as FlightPassenger['seatClass'],
          flightReason: row.purpose as BuiltinFlightReason | null,
        },
      },
      {
        from: row.origin,
        to: row.destination,
        airline: airlineCode,
        aircraft: aircraftCode,
      },
    );
  }

  return collector.result({ skippedRows: skipped.length });
};
