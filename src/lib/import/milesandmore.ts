import { isMatch } from 'date-fns';
import { z } from 'zod';

import { page } from '$app/state';
import type { CreateFlight, FlightPassenger } from '#lib/db/types.ts';
import type { PlatformOptions } from '#lib/import/model.ts';
import { getAircraftByIcao } from '#lib/utils/data/aircraft.ts';
import { getAirlineByIata } from '#lib/utils/data/airlines.ts';
import { getAirportByIata } from '#lib/utils/data/airports/cache.ts';
import { parseLocalISO } from '#lib/utils/datetime/index.ts';

// Miles & More's API returns fixed-width fields padded with trailing spaces
// (e.g. "LX   ", "320  "), and older records may omit fields entirely, so
// every optional string field needs trimming and nullish handling.
const trimmed = z
  .string()
  .nullish()
  .transform((v) => (v && v.trim() ? v.trim() : null));

const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
const isValidDate = (value: string) =>
  dateRegex.test(value) && isMatch(value, 'yyyy-MM-dd');

const MilesAndMoreSegment = z.object({
  DepartureDate: z.string().refine(isValidDate, 'Invalid DepartureDate'),
  ArrivalDate: z.string().refine(isValidDate, 'Invalid ArrivalDate').nullish(),
  OriginAirportCode: trimmed,
  DestinationAirportCode: trimmed,
  AirlineDesignatorCode: trimmed,
  FlightNumber: z.number().int().nullish(),
  CompartmentClass: trimmed,
  AircraftCode: trimmed,
  TimeOnPlane: z.number().int().nullish(),
  DepartureTime: z.string().nullish(),
  ArrivalTime: z.string().nullish(),
  PnrrecordLocator: trimmed,
  StatusMiles: z.number().nullish(),
  StatusPoints: z.number().nullish(),
  GupPoints: z.number().nullish(),
  HonPoints: z.number().nullish(),
  Honmiles: z.number().nullish(),
  AwardMiles: z.number().nullish(),
});

const MilesAndMoreFile = z.object({
  SegmentListResponses: z.unknown().array(),
});

// Lufthansa's trip history (Profile > My flights on lufthansa.com) gives
// airport-local dates as dd.MM.yyyy and times as HH:mm.
const PastTripStop = z.object({
  airportCode: trimmed,
  localDate: z.string().regex(/^\d{2}\.\d{2}\.\d{4}$/),
  localTime: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .nullish(),
});

const PastTrip = z.object({
  departure: PastTripStop,
  arrival: PastTripStop,
  meta: z.object({
    flightNumber: trimmed,
    classLabel: trimmed,
    marketingBookingClass: trimmed,
    bookingCode: trimmed,
    numberOfStops: z.number().int().nullish(),
    airportCodes: z.string().array().nullish(),
    currentSegmentStatuses: z.string().array().nullish(),
    tripDurationInMin: z.number().nullish(),
  }),
});

const PastTripsFile = z.object({
  content: z.unknown().array(),
});

type MilesAndMoreSegment = z.infer<typeof MilesAndMoreSegment>;
type ImportableSegment = MilesAndMoreSegment & {
  OriginAirportCode: string;
  DestinationAirportCode: string;
  AirlineDesignatorCode: string;
  FlightNumber: number;
};

const isImportableSegment = (
  segment: MilesAndMoreSegment,
): segment is ImportableSegment =>
  Boolean(
    segment.OriginAirportCode &&
    segment.DestinationAirportCode &&
    segment.AirlineDesignatorCode &&
    segment.FlightNumber != null,
  );

const parseSegments = (rawSegments: unknown[]) => {
  const segments: ImportableSegment[] = [];
  let skippedRows = 0;

  for (const [index, rawSegment] of rawSegments.entries()) {
    const result = MilesAndMoreSegment.safeParse(rawSegment);
    if (!result.success) {
      console.warn(
        `Miles & More import: skipping invalid segment ${index + 1}`,
        result.error.message,
      );
      skippedRows++;
      continue;
    }
    if (!isImportableSegment(result.data)) {
      console.warn(
        `Miles & More import: skipping invalid segment ${index + 1}, missing airport, airline, or flight number`,
      );
      skippedRows++;
      continue;
    }
    segments.push(result.data);
  }

  return { segments, skippedRows };
};

// Miles & More's CompartmentClass is a single-letter booking/fare class, not
// a standardized cabin class. This is a best-effort heuristic based on
// common Lufthansa Group conventions and may not hold for every operating
// carrier in the export.
const COMPARTMENT_CLASS_MAP: Record<string, FlightPassenger['seatClass']> = {
  F: 'first',
  A: 'first',
  C: 'business',
  J: 'business',
  D: 'business',
  Z: 'business',
  P: 'business',
  W: 'economy+',
  E: 'economy+',
  G: 'economy+',
  N: 'economy+',
  M: 'economy',
  Y: 'economy',
  B: 'economy',
  H: 'economy',
  K: 'economy',
  L: 'economy',
  Q: 'economy',
  T: 'economy',
  V: 'economy',
  S: 'economy',
  O: 'economy',
};

const mapCompartmentClass = (
  compartmentClass: string | null,
): FlightPassenger['seatClass'] => {
  if (!compartmentClass) return null;
  const mapped = COMPARTMENT_CLASS_MAP[compartmentClass.toUpperCase()];
  if (!mapped) {
    console.warn(
      `Miles & More import: unknown compartment class code "${compartmentClass}", leaving seat class unset`,
    );
    return null;
  }
  return mapped;
};

// AirTrail's aircraft table is keyed by ICAO type code, but Miles & More
// only provides IATA type codes. This is a best-effort static mapping
// covering the Lufthansa Group / Star Alliance fleet types most commonly
// seen in Miles & More exports; codes that aren't in this table are left
// unmapped (aircraft stays null) with a console warning. Deliberately
// excluded: generic codes like "757"/"767"/"787" and "AT7" that don't
// specify a variant. Guessing one would silently assign a possibly-wrong
// aircraft, so these are left for manual user mapping.
const IATA_TO_ICAO_AIRCRAFT: Record<string, string> = {
  // Airbus narrowbody
  '319': 'A319',
  '320': 'A320',
  '321': 'A321',
  '32A': 'A320',
  '32B': 'A321',
  '32N': 'A20N',
  '32Q': 'A21N',
  '31X': 'A319',
  // Airbus widebody
  '332': 'A332',
  '333': 'A333',
  '338': 'A338',
  '339': 'A339',
  '343': 'A343',
  '345': 'A345',
  '346': 'A346',
  '359': 'A359',
  '35K': 'A35K',
  '388': 'A388',
  // Airbus A220 (formerly Bombardier CSeries)
  '221': 'BCS1',
  '223': 'BCS3',
  CS1: 'BCS1',
  CS3: 'BCS3',
  // Boeing narrowbody
  '73G': 'B737',
  '738': 'B738',
  '739': 'B739',
  '7M8': 'B38M',
  '7M9': 'B39M',
  // Boeing widebody
  '744': 'B744',
  '748': 'B748',
  '74H': 'B748',
  '74Y': 'B74F',
  '763': 'B763',
  '764': 'B764',
  '76W': 'B763',
  '772': 'B772',
  '773': 'B773',
  '77W': 'B77W',
  '77L': 'B77L',
  '788': 'B788',
  '789': 'B789',
  // Embraer
  '190': 'E190',
  '195': 'E195',
  '290': 'E290',
  '295': 'E295',
  E90: 'E190',
  E95: 'E195',
  // Bombardier / regional
  CR9: 'CRJ9',
  CR7: 'CRJ7',
  CRJ: 'CRJ2',
  DH4: 'DH8D',
  AT5: 'AT45',
};

const resolveAircraft = async (
  aircraftCode: string | null,
  options: PlatformOptions,
) => {
  if (!aircraftCode) return { aircraft: null, mappingKey: null };
  const mappingKey = aircraftCode.toUpperCase();

  if (options.aircraftMapping?.[mappingKey]) {
    return { aircraft: options.aircraftMapping[mappingKey], mappingKey };
  }

  const icao = IATA_TO_ICAO_AIRCRAFT[mappingKey];
  if (!icao) {
    console.warn(
      `Miles & More import: unmapped aircraft type code "${aircraftCode}", leaving aircraft unset`,
    );
    return { aircraft: null, mappingKey };
  }
  return { aircraft: (await getAircraftByIcao(icao)) ?? null, mappingKey };
};

const LOOKUP_BATCH_SIZE = 8;

const resolveUnique = async <T>(
  codes: Iterable<string>,
  resolve: (code: string) => Promise<T>,
): Promise<Map<string, T>> => {
  const uniqueCodes = [...new Set(codes)];
  const resolved = new Map<string, T>();

  for (let index = 0; index < uniqueCodes.length; index += LOOKUP_BATCH_SIZE) {
    const batch = uniqueCodes.slice(index, index + LOOKUP_BATCH_SIZE);
    const entries = await Promise.all(
      batch.map(async (code) => [code, await resolve(code)] as const),
    );
    for (const [code, value] of entries) resolved.set(code, value);
  }

  return resolved;
};

const resolveEntities = async (
  segments: Segment[],
  options: PlatformOptions,
) => {
  const airportCodes = segments.flatMap((segment) => [
    segment.origin,
    segment.destination,
  ]);
  const airlineCodes = segments.map((segment) => segment.airline);
  const aircraftCodes = segments
    .map((segment) => segment.aircraftCode)
    .filter((code): code is string => code !== null);

  const [airports, airlines, aircraft] = await Promise.all([
    resolveUnique(
      airportCodes,
      async (code) =>
        options.airportMapping?.[code] ?? (await getAirportByIata(code)),
    ),
    resolveUnique(
      airlineCodes,
      async (code) =>
        options.airlineMapping?.[code] ?? (await getAirlineByIata(code)),
    ),
    resolveUnique(aircraftCodes, (code) => resolveAircraft(code, options)),
  ]);

  return { airports, airlines, aircraft };
};

const buildNote = (segment: MilesAndMoreSegment): string | null => {
  const parts: string[] = [];
  if (segment.PnrrecordLocator) {
    parts.push(`PNR ${segment.PnrrecordLocator}`);
  }
  if (segment.AwardMiles) {
    parts.push(`${segment.AwardMiles} award miles`);
  }
  if (segment.StatusMiles) {
    parts.push(`${segment.StatusMiles} status miles`);
  }
  if (segment.StatusPoints) {
    parts.push(`${segment.StatusPoints} status points`);
  }
  if (segment.GupPoints) {
    parts.push(`${segment.GupPoints} GUP points`);
  }
  if (segment.HonPoints) {
    parts.push(`${segment.HonPoints} HON points`);
  }
  if (segment.Honmiles) {
    parts.push(`${segment.Honmiles} HON miles`);
  }
  if (parts.length === 0) return null;
  return `Miles & More: ${parts.join(', ')}`;
};

type Segment = {
  date: string;
  origin: string;
  destination: string;
  airline: string;
  flightNumber: string;
  seatClass: FlightPassenger['seatClass'];
  aircraftCode: string | null;
  duration: number | null;
  departure: string | null;
  arrival: string | null;
  // Airport-local times without an offset, rather than absolute instants.
  localTimes: boolean;
  note: string | null;
};

const fromSegmentList = (segment: ImportableSegment): Segment => ({
  date: segment.DepartureDate,
  origin: segment.OriginAirportCode,
  destination: segment.DestinationAirportCode,
  airline: segment.AirlineDesignatorCode,
  flightNumber: `${segment.AirlineDesignatorCode}${segment.FlightNumber}`,
  seatClass: mapCompartmentClass(segment.CompartmentClass),
  aircraftCode: segment.AircraftCode,
  duration: segment.TimeOnPlane ?? null,
  departure: segment.DepartureTime ?? null,
  arrival: segment.ArrivalTime ?? null,
  localTimes: false,
  note: buildNote(segment),
});

const CABIN_LABELS: Record<string, FlightPassenger['seatClass']> = {
  ECONOMY: 'economy',
  PREMIUM_ECONOMY: 'economy+',
  BUSINESS: 'business',
  FIRST: 'first',
};

const toIsoDate = (localDate: string) => {
  const [day, month, year] = localDate.split('.');
  return `${year}-${month}-${day}`;
};

const parsePastTrips = (rawTrips: unknown[]) => {
  const segments: Segment[] = [];
  let skippedRows = 0;

  for (const [index, rawTrip] of rawTrips.entries()) {
    const skip = (reason: string) => {
      console.warn(`Lufthansa import: skipping trip ${index + 1}, ${reason}`);
      skippedRows++;
    };

    const result = PastTrip.safeParse(rawTrip);
    if (!result.success) {
      skip(result.error.message);
      continue;
    }
    const { departure, arrival, meta } = result.data;

    if (meta.currentSegmentStatuses?.some((s) => /CANCEL/i.test(s))) {
      skip('it was cancelled');
      continue;
    }
    // A trip with stops only gives its first departure and last arrival, so
    // it can't be split into its flights.
    if ((meta.numberOfStops ?? 0) > 0 || meta.airportCodes?.length) {
      skip('it has stops');
      continue;
    }

    const flightNumber = meta.flightNumber?.replace(/\s+/g, '') ?? '';
    const airline = /^([A-Z0-9]{2})\d{1,4}[A-Z]?$/.exec(flightNumber)?.[1];
    const date = toIsoDate(departure.localDate);
    if (
      !departure.airportCode ||
      !arrival.airportCode ||
      !airline ||
      !isValidDate(date) ||
      !isValidDate(toIsoDate(arrival.localDate))
    ) {
      skip('missing airport, flight number or date');
      continue;
    }

    const localTime = (stop: z.infer<typeof PastTripStop>) =>
      stop.localTime ? `${toIsoDate(stop.localDate)}T${stop.localTime}` : null;

    segments.push({
      date,
      origin: departure.airportCode,
      destination: arrival.airportCode,
      airline,
      flightNumber,
      seatClass:
        (meta.classLabel && CABIN_LABELS[meta.classLabel.toUpperCase()]) ||
        mapCompartmentClass(meta.marketingBookingClass),
      aircraftCode: null,
      duration:
        meta.tripDurationInMin != null ? meta.tripDurationInMin * 60 : null,
      departure: localTime(departure),
      arrival: localTime(arrival),
      localTimes: true,
      note: meta.bookingCode ? `Lufthansa: PNR ${meta.bookingCode}` : null,
    });
  }

  return { segments, skippedRows };
};

const parseFile = (parsed: unknown) => {
  const segmentList = MilesAndMoreFile.safeParse(parsed);
  if (segmentList.success) {
    const { segments, skippedRows } = parseSegments(
      segmentList.data.SegmentListResponses,
    );
    return { segments: segments.map(fromSegmentList), skippedRows };
  }

  const pastTrips = PastTripsFile.safeParse(parsed);
  if (pastTrips.success) return parsePastTrips(pastTrips.data.content);

  throw new Error(
    "This isn't a Miles & More segment list or a Lufthansa trip history",
  );
};

const toInstant = (
  value: string | null,
  localTimes: boolean,
  airportTz: string | undefined,
) => {
  if (!value) return null;
  const instant = localTimes
    ? new Date(parseLocalISO(value, airportTz ?? 'UTC').getTime())
    : new Date(value);
  return isNaN(instant.getTime()) ? null : instant;
};

export const processMilesAndMoreFile = async (
  input: string,
  options: PlatformOptions,
) => {
  const userId = page.data.user?.id;
  if (!userId) {
    throw new Error('User not found');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(input);
  } catch (_) {
    throw new Error('Invalid JSON found in Miles & More file');
  }

  const { segments, skippedRows } = parseFile(parsed);
  const resolved = await resolveEntities(segments, options);

  const flights: CreateFlight[] = [];
  const unknownAirports: Record<string, number[]> = {};
  const unknownAirlines: Record<string, number[]> = {};
  const unknownAircraft: Record<string, number[]> = {};

  for (const segment of segments) {
    const from = resolved.airports.get(segment.origin) ?? null;
    const to = resolved.airports.get(segment.destination) ?? null;
    const airline = resolved.airlines.get(segment.airline) ?? null;
    const { aircraft, mappingKey: aircraftKey } = segment.aircraftCode
      ? (resolved.aircraft.get(segment.aircraftCode) ?? {
          aircraft: null,
          mappingKey: segment.aircraftCode.toUpperCase(),
        })
      : { aircraft: null, mappingKey: null };

    let departure = toInstant(segment.departure, segment.localTimes, from?.tz);
    let arrival = toInstant(segment.arrival, segment.localTimes, to?.tz);

    // An arrival before its departure can't be repaired: both sources give
    // full dates, so there's no ambiguous day boundary to correct. Drop the
    // exact times rather than importing a negative-duration flight.
    if (departure && arrival && arrival < departure) {
      console.warn(
        `Miles & More import: arrival before departure for ${segment.flightNumber} on ${segment.date}, dropping exact times`,
      );
      departure = null;
      arrival = null;
    }

    const flightIndex = flights.length;

    if (!from) {
      unknownAirports[segment.origin] ??= [];
      unknownAirports[segment.origin]!.push(flightIndex);
    }
    if (!to) {
      unknownAirports[segment.destination] ??= [];
      unknownAirports[segment.destination]!.push(flightIndex);
    }
    if (!airline) {
      unknownAirlines[segment.airline] ??= [];
      unknownAirlines[segment.airline]!.push(flightIndex);
    }
    if (!aircraft && aircraftKey) {
      unknownAircraft[aircraftKey] ??= [];
      unknownAircraft[aircraftKey]!.push(flightIndex);
    }

    flights.push({
      date: segment.date,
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
      datePrecision: 'day',
      departureTerminal: null,
      departureGate: null,
      arrivalTerminal: null,
      arrivalGate: null,
      duration: segment.duration,
      note: segment.note,
      aircraft,
      aircraftReg: null,
      airline: airline || null,
      flightNumber: segment.flightNumber.substring(0, 10),
      passengers: [
        {
          userId,
          seat: null,
          seatNumber: null,
          seatClass: segment.seatClass,
          guestName: null,
          flightReason: null,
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
    skippedRows,
  };
};
