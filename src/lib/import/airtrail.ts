import { z } from 'zod';

import { page } from '$app/state';
import {
  FlightDatePrecisions,
  type Aircraft,
  type Airline,
  type Airport,
} from '#lib/db/types.ts';
import { BACKUP_SCHEMA_VERSION } from '#lib/backup.ts';
import { readBackupFields } from '#lib/import/backup-fields/read-fields.ts';
import {
  createFlightCollector,
  findMapped,
} from '#lib/import/flight-collector.ts';
import {
  legacyFlightSchema,
  processLegacyAirTrailData,
} from '#lib/import/legacy-airtrail.ts';
import type { PlatformOptions } from '#lib/import/model.ts';
import { flightTrackInputSchema } from '#lib/track/schema.ts';
import { api } from '#lib/trpc/index.ts';
import {
  getAircraftByIcao,
  getAircraftByName,
} from '#lib/utils/data/aircraft.ts';
import {
  getAirlineByIcao,
  getAirlineByName,
} from '#lib/utils/data/airlines.ts';
import { getAirportByIcao } from '#lib/utils/data/airports/cache.ts';
import { aircraftSchema } from '#lib/zod/aircraft.ts';
import { airlineSchema } from '#lib/zod/airline.ts';
import { flightAirportSchema } from '#lib/zod/airport.ts';
import {
  flightOptionalInformationSchema,
  flightPassengerSchema,
} from '#lib/zod/flight.ts';

const dateTimePrimitive = z
  .string()
  .datetime({ offset: true })
  .nullable()
  .optional();
const airportRefSchema = z.union([
  flightAirportSchema.omit({ id: true }),
  z.object({ code: z.string().max(4) }),
]);
const airlineRefSchema = airlineSchema.omit({ id: true }).nullable();
const aircraftRefSchema = aircraftSchema.omit({ id: true }).nullable();

const normalizePassengerProperty = (value: unknown) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;

  const flight = value as Record<string, unknown>;
  const sourcePassengers = Array.isArray(flight.passengers)
    ? flight.passengers
    : Array.isArray(flight.seats)
      ? flight.seats
      : null;
  if (!sourcePassengers) return value;

  const legacyReason = flight.flightReason ?? null;
  const passengers = sourcePassengers.map((passenger) => {
    if (
      !passenger ||
      typeof passenger !== 'object' ||
      Array.isArray(passenger)
    ) {
      return passenger;
    }
    const record = passenger as Record<string, unknown>;
    return {
      ...record,
      flightReason: record.flightReason ?? legacyReason,
    };
  });
  const { seats: _seats, flightReason: _flightReason, ...rest } = flight;
  return { ...rest, passengers };
};

const airTrailFlightSchema = z.preprocess(
  normalizePassengerProperty,
  z
    .object({
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      datePrecision: z.enum(FlightDatePrecisions).default('day'),
      from: airportRefSchema,
      to: airportRefSchema,
      departure: z
        .string()
        .datetime({ offset: true, message: 'Invalid datetime' })
        .nullable(),
      arrival: z
        .string()
        .datetime({ offset: true, message: 'Invalid datetime' })
        .nullable(),
      departureScheduled: dateTimePrimitive,
      arrivalScheduled: dateTimePrimitive,
      takeoffScheduled: dateTimePrimitive,
      takeoffActual: dateTimePrimitive,
      landingScheduled: dateTimePrimitive,
      landingActual: dateTimePrimitive,
      duration: z.number().int().nonnegative().nullable(),
      airline: airlineRefSchema,
      aircraft: aircraftRefSchema,
      track: flightTrackInputSchema.nullable().optional(),
    })
    .merge(
      flightOptionalInformationSchema.omit({ airline: true, aircraft: true }),
    )
    // Unlike the form, a backup can hold a flight with only guests.
    .extend({
      passengers: flightPassengerSchema
        .array()
        .min(1, 'Add at least one passenger'),
      customFields: z.record(z.string(), z.unknown()).default({}),
    }),
);

const AirTrailFile = z.object({
  flights: z.unknown().array().min(1, 'At least one flight is required'),
  // Not the sign-up rules: single sign-on has stored names that break them.
  users: z
    .object({
      id: z.string(),
      username: z.string(),
      displayName: z.string(),
    })
    // Other names stay as they are, or a second restore adds the guest again.
    .transform((user) => ({
      ...user,
      displayName: user.displayName.trim() ? user.displayName : user.username,
    }))
    .array()
    .min(1, 'At least one user is required'),
  /** What the custom fields are. Older exports only have their values. */
  customFields: z.unknown().array().catch([]),
});

type AirportRef = z.infer<typeof airportRefSchema>;
type AirlineRef = z.infer<typeof airlineRefSchema>;
type AircraftRef = z.infer<typeof aircraftRefSchema>;

const getAirportCode = (airport: AirportRef) =>
  'icao' in airport ? airport.icao : airport.code;

const getAirlineCode = (airline: AirlineRef) => airline?.icao ?? null;

const getAircraftCode = (aircraft: AircraftRef) => aircraft?.icao ?? null;

const getAirlineName = (airline: AirlineRef) => airline?.name ?? null;

const getAircraftName = (aircraft: AircraftRef) => aircraft?.name ?? null;

const resolveAirport = async (
  airport: AirportRef,
  airportMapping?: Record<string, Airport>,
) => {
  const code = getAirportCode(airport);
  return airportMapping?.[code] ?? (await getAirportByIcao(code));
};

const resolveAirline = async (
  airline: AirlineRef,
  airlineMapping?: Record<string, Airline>,
) => {
  if (!airline) return null;

  const code = getAirlineCode(airline);
  const name = getAirlineName(airline);
  if (code) {
    return airlineMapping?.[code] ?? (await getAirlineByIcao(code));
  }
  if (name) {
    return await getAirlineByName(name);
  }

  return null;
};

const resolveAircraft = async (
  aircraft: AircraftRef,
  aircraftMapping?: Record<string, Aircraft>,
) => {
  const code = getAircraftCode(aircraft);
  const key = code || getAircraftName(aircraft);
  return {
    aircraft: await findMapped(
      aircraftMapping,
      key,
      code ? getAircraftByIcao : getAircraftByName,
    ),
    aircraftKey: key,
  };
};

const parseFlights = <T>(flights: unknown[], schema: z.ZodType<T>) => {
  const valid: T[] = [];
  const skipped: { index: number; error: z.ZodError }[] = [];
  for (const [index, flight] of flights.entries()) {
    const result = schema.safeParse(flight);
    if (result.success) valid.push(result.data);
    else skipped.push({ index, error: result.error });
  }
  return { valid, skipped };
};

const warnSkipped = (skipped: { index: number; error: z.ZodError }[]) => {
  for (const { index, error } of skipped) {
    console.warn(`Skipping flight ${index + 1}: `, error);
  }
};

export const processAirTrailFile = async (
  input: string,
  options: PlatformOptions,
) => {
  const user = page.data.user;
  if (!user) {
    throw new Error('User not found');
  }

  let parsed;
  try {
    parsed = JSON.parse(input);
  } catch (_) {
    throw new Error('Invalid JSON found in AirTrail file');
  }

  const schemaVersion =
    parsed && typeof parsed === 'object' && 'schemaVersion' in parsed
      ? parsed.schemaVersion
      : undefined;
  if (
    typeof schemaVersion === 'number' &&
    schemaVersion > BACKUP_SCHEMA_VERSION
  ) {
    throw new Error('This file needs a newer version of AirTrail');
  }

  const result = AirTrailFile.safeParse(parsed);
  if (!result.success) {
    throw new Error(result.error.message);
  }

  const { users, flights } = result.data;
  const { valid, skipped } = parseFlights(flights, airTrailFlightSchema);
  // Exports from before v3 have no schema version and a different shape.
  if (schemaVersion === undefined && skipped.length > 0) {
    const legacy = parseFlights(flights, legacyFlightSchema);
    if (legacy.valid.length > valid.length) {
      warnSkipped(legacy.skipped);
      const imported = await processLegacyAirTrailData(
        { users, flights: legacy.valid },
        options,
      );
      return { ...imported, skippedRows: legacy.skipped.length };
    }
  }
  warnSkipped(skipped);

  const collector = createFlightCollector();
  const data = { users, flights: valid };
  const dataUsers = data.users.reduce<
    Record<
      string,
      {
        id: string;
        username: string;
        displayName: string;
      }
    >
  >((acc, user) => {
    acc[user.id] = user;
    return acc;
  }, {});
  const localUsers =
    options.importMode === 'restore' ? await api.user.list.query() : [user];

  const getMappedUserId = (exportedUserId: string) => {
    const exportedUser = dataUsers[exportedUserId];
    if (!exportedUser) return null;

    const requestedUserId = options.userMapping?.[exportedUser.id];
    const requestedUser = requestedUserId
      ? localUsers.find((localUser) => localUser.id === requestedUserId)
      : null;
    if (options.userMapping) return requestedUser?.id ?? null;

    return (
      localUsers.find(
        (localUser) => localUser.username === exportedUser.username,
      )?.id ?? null
    );
  };

  const exportedUsers = data.users.map((exportedUser) => {
    const mappedUserId = getMappedUserId(exportedUser.id);

    return {
      id: exportedUser.id,
      username: exportedUser.username,
      displayName: exportedUser.displayName,
      mappedUserId,
    };
  });

  const ownFlights =
    options.importMode === 'restore'
      ? data.flights
      : data.flights.filter((flight) =>
          flight.passengers.some(
            (passenger) =>
              passenger.userId != null &&
              getMappedUserId(passenger.userId) === user.id,
          ),
        );

  const { flights: rawFlights, backupFields } = await readBackupFields(
    ownFlights,
    result.data.customFields,
    {
      mappings: {
        airports: options.airportMapping,
        airlines: options.airlineMapping,
        aircraft: options.aircraftMapping,
      },
      choices: options.fieldChoices,
    },
  );

  for (const rawFlight of rawFlights) {
    const passengers = rawFlight.passengers.map((passenger) => {
      const dataUser = dataUsers?.[passenger.userId ?? ''];
      const mappedUserId = dataUser ? getMappedUserId(dataUser.id) : null;
      const user = mappedUserId
        ? localUsers.find((user) => user.id === mappedUserId)
        : null;

      /*
      1. If the user is known, no guest name is needed.
      2. If the user is unknown, but the guest name is known, use the guest name.
      3. If the user is unknown and the guest name is unknown, use the provided display name (this could happen if the user is not in the database).
       */
      const guestName = user
        ? null
        : passenger.guestName
          ? passenger.guestName
          : dataUser
            ? dataUser.displayName
            : null;

      return {
        ...passenger,
        userId: user?.id ?? null,
        guestName,
      };
    });

    const fromCode = getAirportCode(rawFlight.from);
    const toCode = getAirportCode(rawFlight.to);
    const airlineCode = getAirlineCode(rawFlight.airline);
    const from = await resolveAirport(rawFlight.from, options.airportMapping);
    const to = await resolveAirport(rawFlight.to, options.airportMapping);
    const airline = await resolveAirline(
      rawFlight.airline,
      options.airlineMapping,
    );
    const { aircraft, aircraftKey } = await resolveAircraft(
      rawFlight.aircraft,
      options.aircraftMapping,
    );

    collector.add(
      {
        ...rawFlight,
        from,
        to,
        airline,
        aircraft,
        passengers,
      },
      {
        from: fromCode,
        to: toCode,
        airline: airlineCode,
        aircraft: aircraftKey,
      },
    );
  }

  return {
    ...collector.result({ exportedUsers, skippedRows: skipped.length }),
    backupFields,
  };
};
