import { BACKUP_SCHEMA_VERSION } from '#lib/backup.ts';
import { db } from '#lib/db/index.ts';
import type { Flight } from '#lib/db/types.ts';
import {
  flightTrackPayloadSchema,
  type FlightTrackInput,
} from '#lib/track/schema.ts';
import { omit } from '#lib/utils/other.ts';
import type { AuthorizationContext } from '#lib/server/authorization/context.ts';
import { hasPermission } from '#lib/server/authorization/authorize.ts';
import { listFlightsInScope } from '#lib/server/flight/flight-queries.ts';
import { orderNewestFirst } from '#lib/flight/order.ts';
import type { ResolvedFlightScope } from '#lib/flight/scope.ts';
import { loadBackupCustomFields } from '#lib/server/utils/backup-custom-fields.ts';

export type BackupFormat = 'json' | 'yaml';

export const referencedBackupUserIds = (
  flights: readonly {
    passengers: readonly { userId: string | null }[];
  }[],
) => [
  ...new Set(
    flights.flatMap((flight) =>
      flight.passengers.flatMap((passenger) =>
        passenger.userId ? [passenger.userId] : [],
      ),
    ),
  ),
];

/** Everything in `scope`, as the person with `authorization` may see it. */
export const generateBackup = async (
  scope: ResolvedFlightScope,
  authorization: AuthorizationContext,
) => {
  // Oldest first, so an import, which numbers flights in file order, keeps the
  // order of flights that share a date and have no time.
  const res = orderNewestFirst(
    await listFlightsInScope(scope),
    (flight) => flight,
  ).reverse();
  const userIds = referencedBackupUserIds(res);
  const users =
    userIds.length === 0
      ? []
      : await db
          .selectFrom('user')
          .select(['id', 'displayName', 'username'])
          .where('id', 'in', userIds)
          .execute();
  const flightIds = res.map((f) => f.id);
  const passengerIds = res.flatMap((flight) =>
    flight.passengers.map((passenger) => passenger.id),
  );
  const trackRows =
    flightIds.length > 0
      ? await db
          .selectFrom('flightTrack')
          .select(['flightId', 'track', 'sourceFormat', 'sourceName'])
          .where('flightId', 'in', flightIds)
          .execute()
      : [];
  const tracksByFlight = new Map<number, FlightTrackInput>(
    trackRows.map((row) => {
      const track = flightTrackPayloadSchema.parse(row.track);
      return [
        row.flightId,
        {
          ...track,
          sourceFormat: row.sourceFormat,
          sourceName: row.sourceName,
        },
      ];
    }),
  );

  const { definitions, valuesOf } = await loadBackupCustomFields(
    { flight: flightIds, flight_passenger: passengerIds },
    // Settings shows the fields that are turned off only to these people.
    { withInactive: hasPermission(authorization, 'custom_fields.manage') },
  );

  const flights = res.map((flight: Flight) => ({
    ...omit(flight, ['id', 'trackDistance', 'sortKey']),
    from: flight.from ? omit(flight.from, ['id']) : null,
    to: flight.to ? omit(flight.to, ['id']) : null,
    airline: flight.airline ? omit(flight.airline, ['id']) : null,
    aircraft: flight.aircraft ? omit(flight.aircraft, ['id']) : null,
    passengers: flight.passengers.map((passenger) => ({
      ...omit(passenger, ['id', 'flightId']),
      ...valuesOf('flight_passenger', passenger.id),
    })),
    ...(tracksByFlight.has(flight.id)
      ? { track: tracksByFlight.get(flight.id) }
      : {}),
    ...valuesOf('flight', flight.id),
  }));

  return {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    users,
    customFields: definitions,
    flights,
  };
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const yamlKey = (key: string) =>
  /^[A-Za-z_][A-Za-z0-9_-]*$/.test(key) ? key : JSON.stringify(key);

const yamlScalar = (value: unknown) => {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return JSON.stringify(String(value));
};

const isScalar = (value: unknown) =>
  value === null ||
  value === undefined ||
  typeof value === 'string' ||
  typeof value === 'number' ||
  typeof value === 'boolean';

export const stringifyYaml = (value: unknown, indent = 0): string => {
  const prefix = ' '.repeat(indent);

  if (isScalar(value)) {
    return `${prefix}${yamlScalar(value)}`;
  }

  if (Array.isArray(value)) {
    if (value.length === 0) return `${prefix}[]`;
    return value
      .map((item) => {
        if (isScalar(item)) return `${prefix}- ${yamlScalar(item)}`;
        return `${prefix}-\n${stringifyYaml(item, indent + 2)}`;
      })
      .join('\n');
  }

  if (isObject(value)) {
    const entries = Object.entries(value);
    if (entries.length === 0) return `${prefix}{}`;
    return entries
      .map(([key, item]) => {
        if (isScalar(item)) {
          return `${prefix}${yamlKey(key)}: ${yamlScalar(item)}`;
        }
        return `${prefix}${yamlKey(key)}:\n${stringifyYaml(item, indent + 2)}`;
      })
      .join('\n');
  }

  return `${prefix}${yamlScalar(value)}`;
};

export const serializeBackup = (backup: unknown, format: BackupFormat) => {
  if (format === 'yaml') {
    return `${stringifyYaml(backup)}\n`;
  }
  return `${JSON.stringify(backup, null, 2)}\n`;
};

/** `json` when absent; null for a format that is not supported. */
export const parseBackupFormat = (
  value: string | null,
): BackupFormat | null => {
  if (value === null || value === 'json') return 'json';
  if (value === 'yaml' || value === 'yml') return 'yaml';
  return null;
};

const BACKUP_CONTENT_TYPES: Record<BackupFormat, string> = {
  json: 'application/json; charset=utf-8',
  yaml: 'application/yaml; charset=utf-8',
};

export const backupDownload = (
  backup: unknown,
  format: BackupFormat,
  headers: Record<string, string> = {},
) =>
  new Response(serializeBackup(backup, format), {
    headers: {
      'Content-Disposition': `attachment; filename="airtrail.${format}"`,
      'Content-Type': BACKUP_CONTENT_TYPES[format],
      ...headers,
    },
  });
