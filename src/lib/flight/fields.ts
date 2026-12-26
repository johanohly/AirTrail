/*
 * The simple fields of a flight, defined once for the form, the API, the
 * importers, flight lookups, backups and everywhere they are shown. A new
 * detail only has to be added to `AIRPORT_DETAIL_FIELDS`, the database schema,
 * `openapi.yaml` and, if a flight lookup knows it, that provider.
 */

/*
 * The longest text a flight can store. The form, the API and the importers all
 * use these, because a flight one of them accepts must stay editable in the
 * form and restorable from a backup.
 */
export const MAX_FLIGHT_TEXT_LENGTH = 500;
export const MAX_NOTE_LENGTH = 10_000;
export const MAX_GUEST_NAME_LENGTH = 100;
export const MAX_SEAT_NUMBER_LENGTH = 20;

export type FlightSide = 'departure' | 'arrival';

/** What a flight stores as text about each of its airports. */
export const AIRPORT_DETAIL_FIELDS = [
  {
    name: 'departureTerminal',
    side: 'departure',
    label: 'Terminal',
    placeholder: 'e.g. 2E',
  },
  {
    name: 'departureGate',
    side: 'departure',
    label: 'Gate',
    placeholder: 'e.g. A12',
  },
  {
    name: 'arrivalTerminal',
    side: 'arrival',
    label: 'Terminal',
    placeholder: 'e.g. 1',
  },
  {
    name: 'arrivalGate',
    side: 'arrival',
    label: 'Gate',
    placeholder: 'e.g. B7',
  },
  {
    name: 'departureRunway',
    side: 'departure',
    label: 'Runway',
    placeholder: 'e.g. 34R',
  },
  {
    name: 'arrivalRunway',
    side: 'arrival',
    label: 'Runway',
    placeholder: 'e.g. 16L',
  },
] as const satisfies readonly {
  name: string;
  side: FlightSide;
  label: string;
  placeholder: string;
}[];

export type AirportDetailName = (typeof AIRPORT_DETAIL_FIELDS)[number]['name'];
export type AirportDetails = Record<AirportDetailName, string | null>;

export const AIRPORT_DETAIL_NAMES: readonly AirportDetailName[] =
  AIRPORT_DETAIL_FIELDS.map(({ name }) => name);

/** For example "Departure terminal". */
export const airportDetailLabel = (name: AirportDetailName) => {
  const { side, label } = AIRPORT_DETAIL_FIELDS.find((f) => f.name === name)!;
  return `${side === 'departure' ? 'Departure' : 'Arrival'} ${label.toLowerCase()}`;
};

/** For example `['Terminal 2E', 'Gate A12']`, leaving out what isn't known. */
export const airportDetailParts = (
  flight: AirportDetails,
  side: FlightSide,
): string[] =>
  AIRPORT_DETAIL_FIELDS.filter(
    (field) => field.side === side && flight[field.name],
  ).map(({ name, label }) => `${label} ${flight[name]}`);

/** The stored times, all UTC ISO instants. */
export const FLIGHT_TIME_NAMES = [
  'departure',
  'arrival',
  'departureScheduled',
  'arrivalScheduled',
  'takeoffScheduled',
  'takeoffActual',
  'landingScheduled',
  'landingActual',
] as const;

/** An object with a value for each name. */
export const mapNames = <Name extends string, Value>(
  names: readonly Name[],
  value: (name: Name) => Value,
) =>
  Object.fromEntries(names.map((name) => [name, value(name)])) as Record<
    Name,
    Value
  >;

/** The airport details of anything that may hold them, with null for the rest. */
export const pickAirportDetails = (
  source: Partial<Record<AirportDetailName, string | null>>,
): AirportDetails =>
  mapNames(AIRPORT_DETAIL_NAMES, (name) => source[name] ?? null);
