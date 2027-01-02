import type { Airport } from '#lib/db/types.ts';
import type { FlightData } from '#lib/utils/data/data.ts';

export type RecapAirport = Pick<Airport, 'id' | 'lat' | 'lon' | 'country'> & {
  code: string;
  city: string;
  countryName: string;
};

export type RecapFlight = {
  i: number;
  id: number;
  from: RecapAirport | null;
  to: RecapAirport | null;
  km: number | null;
  minutes: number | null;
  month: number | null;
  dayOfYear: number | null;
  /** Days until the next departure, wherever that was from. */
  pause: number | null;
  connection: boolean;
  /** The log shows a visit here, rather than a change of planes. */
  stayed: boolean;
  nights: number | null;
};

export type RecapStop = RecapAirport & { first: boolean; legs: RecapFlight[] };
export type RecapTrip = {
  legs: RecapFlight[];
  dest: RecapAirport | null;
  via: RecapAirport[];
  nights: number | null;
  /** The way home from a trip that began last year. */
  homecoming: boolean;
};

export type RecapYear = {
  label: number;
  flights: FlightData[];
  legs: RecapFlight[];
  stops: RecapStop[];
  fresh: RecapStop[];
  /** Every trip in the year. Empty where the log doesn't tell them apart. */
  trips: RecapTrip[];
  /** What the timeline and the replay go through: the trips, or months. */
  groups: RecapTrip[];
  groupedByMonth: boolean;
  base: RecapAirport | null;
  isBase: (place: RecapAirport | null) => boolean;
  newCountries: number;
};
