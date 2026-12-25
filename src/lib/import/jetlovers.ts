import { z } from 'zod';

import type { FlightPassenger } from '#lib/db/types.ts';
import {
  createFlightCollector,
  findMapped,
} from '#lib/import/flight-collector.ts';
import type { PlatformOptions } from '#lib/import/model.ts';
import { parseCsv } from '#lib/utils/index.ts';
import { getAircraftByName } from '#lib/utils/data/aircraft.ts';
import {
  getAirlineByIata,
  getAirlineByIcao,
  getAirlineByName,
} from '#lib/utils/data/airlines.ts';
import { getAirportByIata } from '#lib/utils/data/airports/cache.ts';
import type { BuiltinFlightReason } from '#lib/flight/reasons.ts';

const nullTransformer = (value: string) => {
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
};

const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

const JetLoversFlight = z.object({
  id: z.string().transform(nullTransformer),
  date: z.string().regex(dateRegex),
  from: z.string(),
  to: z.string(),
  miles: z.string().transform(nullTransformer),
  airline: z.string().transform(nullTransformer),
  flightnum: z.string().transform(nullTransformer),
  aircraft: z.string().transform(nullTransformer),
  aircraft_reg: z.string().transform(nullTransformer),
  class: z.string().transform(nullTransformer),
  reason: z.string().transform(nullTransformer),
  seat_type: z.string().transform(nullTransformer),
  seat: z.string().transform(nullTransformer),
});

const JETLOVERS_SEAT_TYPE_MAP: Record<string, FlightPassenger['seat']> = {
  W: 'window',
  A: 'aisle',
  M: 'middle',
};
const JETLOVERS_SEAT_CLASS_MAP: Record<string, FlightPassenger['seatClass']> = {
  F: 'first',
  C: 'business',
  B: 'business',
  P: 'economy+',
  Y: 'economy',
};
const JETLOVERS_FLIGHT_REASON_MAP: Record<string, BuiltinFlightReason> = {
  B: 'business',
  L: 'leisure',
  C: 'crew',
  O: 'other',
};

const mapNullableCode = <T>(map: Record<string, T>, value: string | null) => {
  if (!value) return null;
  return map[value.trim().toUpperCase()] ?? null;
};

const mapSeatType = (seatType: string | null): FlightPassenger['seat'] => {
  return mapNullableCode(JETLOVERS_SEAT_TYPE_MAP, seatType);
};

const mapSeatClass = (
  seatClass: string | null,
): FlightPassenger['seatClass'] => {
  return mapNullableCode(JETLOVERS_SEAT_CLASS_MAP, seatClass);
};

const mapFlightReason = (reason: string | null): BuiltinFlightReason | null => {
  return mapNullableCode(JETLOVERS_FLIGHT_REASON_MAP, reason);
};

const extractAirlineCodeFromFlightNumber = (flightNumber: string | null) => {
  if (!flightNumber) return null;
  return (
    flightNumber.match(/^([A-Za-z]{2,3})\*?\d/)?.[1]?.toUpperCase() ?? null
  );
};

const lookupAirline = async (
  row: z.infer<typeof JetLoversFlight>,
  options: PlatformOptions,
) => {
  const name = row.airline?.trim() || null;
  const flightNumberCode = options.airlineFromFlightNumber
    ? extractAirlineCodeFromFlightNumber(row.flightnum)
    : null;
  const mappingKey = name ?? flightNumberCode;

  if (mappingKey && options.airlineMapping?.[mappingKey]) {
    return {
      airline: options.airlineMapping[mappingKey],
      airlineKey: mappingKey,
    };
  }

  let airline = name ? await getAirlineByName(name) : null;
  airline ??= flightNumberCode
    ? ((await getAirlineByIata(flightNumberCode)) ??
      (await getAirlineByIcao(flightNumberCode)))
    : null;

  return { airline, airlineKey: mappingKey };
};

export const processJetLoversFile = async (
  input: string,
  options: PlatformOptions,
) => {
  const { rows: data, skipped } = parseCsv(input, JetLoversFlight);
  const collector = createFlightCollector();

  for (const row of data) {
    const fromCode = row.from.trim().toUpperCase();
    const toCode = row.to.trim().toUpperCase();

    const from = await findMapped(
      options.airportMapping,
      fromCode,
      getAirportByIata,
    );
    const to = await findMapped(
      options.airportMapping,
      toCode,
      getAirportByIata,
    );

    const { airline, airlineKey } = await lookupAirline(row, options);
    const aircraft = row.aircraft
      ? await getAircraftByName(row.aircraft)
      : null;
    const flightNumber = row.flightnum?.replace('*', '') ?? null;
    collector.add(
      {
        date: row.date,
        from,
        to,
        flightNumber: flightNumber ? flightNumber.substring(0, 10) : null,
        airline,
        aircraft,
        aircraftReg: row.aircraft_reg
          ? row.aircraft_reg.substring(0, 10)
          : null,
        passenger: {
          seat: mapSeatType(row.seat_type),
          seatClass: mapSeatClass(row.class),
          seatNumber: row.seat ? row.seat.substring(0, 5) : null,
          flightReason: mapFlightReason(row.reason),
        },
      },
      { from: fromCode, to: toCode, airline: airlineKey },
    );
  }

  return collector.result({ skippedRows: skipped.length });
};
