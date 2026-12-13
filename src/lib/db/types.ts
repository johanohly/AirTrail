import type {
  aircraft,
  airline,
  airport,
  api_key,
  calendar_feed,
  flight,
  flight_track,
  public_share,
  flight_passenger,
  user,
  visited_country,
} from '#lib/db/schema';
import type { FlightTrackInput } from '#lib/track/schema.ts';
import type { Insertable, Kysely, Selectable, Transaction } from 'kysely';
import type { DB } from '#lib/db/schema';
import type { FieldType } from '#lib/utils/custom-fields.ts';

/** Either a pooled connection or an open transaction. */
export type DatabaseConnection = Kysely<DB> | Transaction<DB>;

export type FullUser = Selectable<user>;
export type User = Omit<FullUser, 'password' | 'customFlightReasons'>;
export const publicUserFields = [
  'id',
  'username',
  'displayName',
  'roleId',
  'isOwner',
  'roleAssignmentSource',
  'avatarHash',
  'avatarSource',
  'distanceUnit',
  'windSpeedUnit',
  'temperatureUnit',
  'pressureUnit',
  'timeFormat',
  'dateFormat',
  'weekStartsOn',
  'flightTimeDisplay',
] as const satisfies readonly (keyof User)[];
export type PublicUser = Pick<User, (typeof publicUserFields)[number]> & {
  roleName: string | null;
};
/** `avatarLocked`: the picture syncs from the identity provider. */
export type DirectoryUser = PublicUser & {
  canManage: boolean;
  avatarLocked: boolean;
};
export type PageUser = PublicUser & {
  hasOAuthLinked: boolean;
  hasPassword: boolean;
  avatarLocked: boolean;
};
export type ApiKey = Omit<Selectable<api_key>, 'key' | 'userId'>;
export type Aircraft = Selectable<aircraft>;
export type Airline = Selectable<airline>;
export type Airport = Selectable<airport>;
export type CreateAirport = Insertable<airport>;
export type FlightPassengerRecord = Selectable<flight_passenger>;
export type FlightCustomFieldValue = {
  key: string;
  label: string;
  fieldType: FieldType;
  /** The field's position in the settings list. */
  order: number;
  /** Airport, airline and aircraft values hold the name instead of the id. */
  value: unknown;
};
export type FlightPassenger = FlightPassengerRecord & {
  user: Pick<User, 'id' | 'displayName' | 'username' | 'avatarHash'> | null;
  /** Only `flight.list` attaches these, for the flight list and its filters. */
  customFieldValues?: FlightCustomFieldValue[];
};
export type Flight = Omit<
  Selectable<flight>,
  'fromId' | 'toId' | 'aircraftId' | 'airlineId'
> & {
  from: Airport | null;
  to: Airport | null;
  passengers: FlightPassenger[];
  aircraft: Aircraft | null;
  airline: Airline | null;
  /** Kilometres measured along the stored track, if there is one. */
  trackDistance: number | null;
  /** Only `flight.list` attaches these, for the flight list and its filters. */
  customFieldValues?: FlightCustomFieldValue[];
};
export type FlightTrack = Selectable<flight_track>;
type CreateFlightAirport = Partial<Airport>;
type CreateFlightEntityReference<T extends { id: number }> = Omit<
  Partial<T>,
  'id'
> & { id: number | null };
export type CreateFlightPassenger = Omit<
  FlightPassengerRecord,
  'flightId' | 'id'
> & {
  id?: number;
  customFields?: Record<string, unknown>;
};
type FlightRecord = Omit<
  Selectable<flight>,
  | 'id'
  | 'fromId'
  | 'toId'
  | 'aircraftId'
  | 'airlineId'
  | 'manualDistance'
  | 'sortKey'
>;
export type CreateFlight = FlightRecord & {
  /** Left out to keep the stored value on update. */
  manualDistance?: number | null;
  from: CreateFlightAirport | null;
  to: CreateFlightAirport | null;
  aircraft: CreateFlightEntityReference<Aircraft> | null;
  airline: CreateFlightEntityReference<Airline> | null;
  passengers: CreateFlightPassenger[];
  track?: FlightTrackInput | null;
};
export type PublicShare = Selectable<public_share>;
export type CalendarFeed = Selectable<calendar_feed>;
export type VisitedCountry = Selectable<visited_country>;

export function wasVisited(country: Pick<VisitedCountry, 'status'>): boolean {
  return country.status === 'visited' || country.status === 'lived';
}

export const AirportTypes = [
  'small_airport',
  'medium_airport',
  'large_airport',
  'heliport',
  'balloonport',
  'seaplane_base',
  'closed',
] as const;
export const Continents = ['AF', 'AS', 'EU', 'NA', 'OC', 'SA', 'AN'] as const;
export const ContinentMap = {
  EU: 'Europe',
  NA: 'North America',
  SA: 'South America',
  AS: 'Asia',
  AF: 'Africa',
  OC: 'Oceania',
  AN: 'Antarctica',
};

export const SeatTypes = [
  'window',
  'aisle',
  'middle',
  'pilot',
  'copilot',
  'jumpseat',
  'other',
] as const;
export const SeatTypeLabels: Record<(typeof SeatTypes)[number], string> = {
  window: 'Window',
  aisle: 'Aisle',
  middle: 'Middle',
  pilot: 'Pilot',
  copilot: 'Co-pilot',
  jumpseat: 'Jumpseat',
  other: 'Other',
};
export const SeatClasses = [
  'economy',
  'economy+',
  'business',
  'first',
  'private',
] as const;
export const FlightReasons = ['leisure', 'business', 'crew', 'other'] as const;
export const FlightDatePrecisions = ['day', 'month', 'year'] as const;
export type FlightDatePrecision = (typeof FlightDatePrecisions)[number];

export const ShareFlightSelections = [
  'all',
  'past',
  'upcoming',
  'custom',
] as const;
export type ShareFlightSelection = (typeof ShareFlightSelections)[number];

export const VisitedCountryStatus = [
  'lived',
  'visited',
  'layover',
  'wishlist',
] as const;
