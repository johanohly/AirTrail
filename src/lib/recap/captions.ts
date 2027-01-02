import type { Highlight } from './highlights';
import { MONTHS } from './recap-year';
import type { RecapYear, RecapAirport, RecapTrip } from './types';

const WORDS = [
  'No',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
];
const word = (n: number) => WORDS[n] ?? String(n);
const count = (n: number, one: string, many = one + 's') =>
  `${word(n).toLowerCase()} ${n === 1 ? one : many}`;

export const list = (items: string[], max = items.length) => {
  const shown = items.slice(0, max);
  const rest = items.length - shown.length;
  if (rest > 0) return `${shown.join(', ')} and ${rest} more`;
  if (shown.length < 2) return shown.join('');
  return `${shown.slice(0, -1).join(', ')} and ${shown.at(-1)}`;
};

/** The city, with the code where a city's other airport was used too. */
export const airportName = (year: RecapYear, place: RecapAirport) =>
  year.stops.some((s) => s.city === place.city && s.id !== place.id)
    ? `${place.city} ${place.code}`
    : place.city;

const airportSummary = (airports: number, fresh: number, name = 'you') => {
  if (!airports) return '';
  if (airports === 1) return `One airport${fresh ? `, new to ${name}` : ''}.`;
  return `${airports} airports, ${fresh} of them new to ${name}.`;
};
/** `name` is whose year it is, if not the reader's own. */
export const summary = (year: RecapYear, name?: string) => {
  const fresh = year.fresh.length;
  if (!year.base) return airportSummary(year.stops.length, fresh, name);
  const trips = year.trips.filter((t) => !t.homecoming);
  // A trip can also begin at an airport you reached by other means.
  const from = trips.every((t) => year.isBase(t.legs[0]!.from))
    ? ` from ${year.base.city}`
    : '';
  if (trips.length === 1) {
    const { dest } = trips[0]!;
    if (!dest) return `One trip${from}.`;
    if (dest.id === year.base.id) return `One round trip${from}.`;
    const isNew = year.fresh.some((s) => s.id === dest.id);
    return `One trip${from}, to ${airportName(year, dest)}.${isNew ? ` It was ${name ? `${name}'s` : 'your'} first time landing there.` : ''}`;
  }
  const start = `${word(trips.length)} trips${from}`;
  if (!fresh) return `${start}, all to airports ${name ?? 'you'} knew.`;
  const countries = year.newCountries
    ? ` and ${count(year.newCountries, 'new country', 'new countries')}`
    : '';
  return `${start}, with ${count(fresh, 'new airport')}${countries}.`;
};

const tripTitle = (trip: RecapTrip) => {
  if (!trip.dest) return '';
  if (!trip.via.length) return trip.dest.city;
  return `${trip.dest.city} via ${list(
    trip.via.map((airport) => airport.city),
    3,
  )}`;
};

const tripMonths = (trip: RecapTrip) => {
  const first = trip.legs[0]!.month;
  const last = trip.legs.at(-1)!.month;
  if (first === null || last === null) return 'Month unknown';
  return first === last
    ? MONTHS[first]!
    : `${MONTHS[first]!.slice(0, 3)} to ${MONTHS[last]!.slice(0, 3)}`;
};

export const tripCaption = (trip: RecapTrip) =>
  [tripMonths(trip), tripTitle(trip)].filter(Boolean).join(', ');

const groupName = (year: RecapYear) => {
  if (!year.groupedByMonth) return 'trip';
  const months = year.groups.map((t) => t.legs[0]!.month);
  return months.includes(null) || new Set(months).size < months.length
    ? 'group'
    : 'month';
};

const newAirportCaption = (year: RecapYear, trip: RecapTrip) => {
  const first = year.fresh.filter((stop) => trip.legs.includes(stop.legs[0]!));
  if (!first.length) return '';
  if (first.length > 3) return `${first.length} new airports`;
  return `${list(first.map((stop) => stop.city))} for the first time`;
};

export const replayCaption = (
  year: RecapYear,
  highlight: Highlight | null,
  trip: RecapTrip | null,
  duration: number,
) => {
  const quantity = (count: number, one: string) =>
    `${count} ${one}${count === 1 ? '' : 's'}`;
  if (highlight)
    return {
      title: highlight.value,
      detail:
        highlight.id === 'new'
          ? highlight.label
          : `${highlight.label}, ${highlight.metric}`,
    };
  if (trip) {
    return {
      title: tripCaption(trip),
      detail: [
        quantity(trip.legs.length, 'flight'),
        trip.nights ? quantity(trip.nights, 'night') : '',
        newAirportCaption(year, trip),
      ]
        .filter(Boolean)
        .join(', '),
    };
  }
  return {
    title: 'Play the year',
    // The way home from last year's trip is on the timeline, but isn't one of
    // this year's trips.
    detail: `${year.trips.some((t) => t.homecoming) && !year.groupedByMonth ? quantity(year.legs.length, 'flight') : quantity(year.groups.length, groupName(year))} in ${Math.round(duration / 1000)} seconds${year.groups.length > 1 ? ', or pick one' : ''}`,
  };
};
