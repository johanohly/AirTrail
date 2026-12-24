import {
  MONTHS,
  type Leg,
  type Place,
  type Trip,
  type Year,
} from '#lib/recap/data.ts';
import { greatCircleDistance } from '#lib/utils/flight-distance.ts';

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
const nameOf = (year: Year, place: Place) =>
  year.stops.some((s) => s.city === place.city && s.id !== place.id)
    ? `${place.city} ${place.code}`
    : place.city;

export const summary = (year: Year) => {
  const fresh = year.fresh.length;
  if (!year.base) {
    const n = year.stops.length;
    return n
      ? n === 1
        ? `One airport${fresh ? ', new to you' : ''}.`
        : `${n} airports, ${fresh} of them new to you.`
      : '';
  }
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
    return `One trip${from}, to ${nameOf(year, dest)}.${isNew ? ' It was your first time landing there.' : ''}`;
  }
  const start = `${word(trips.length)} trips${from}`;
  if (!fresh) return `${start}, all to airports you knew.`;
  return `${start}, with ${count(fresh, 'new airport')}${
    year.newCountries
      ? ` and ${count(year.newCountries, 'new country', 'new countries')}`
      : ''
  }.`;
};

const tripTitle = (trip: Trip) =>
  trip.dest
    ? trip.via.length
      ? `${trip.dest.city} via ${list(
          trip.via.map((p) => p.city),
          3,
        )}`
      : trip.dest.city
    : '';

const tripMonths = (trip: Trip) => {
  const first = trip.legs[0]!.month;
  const last = trip.legs.at(-1)!.month;
  if (first === null || last === null) return 'Month unknown';
  return first === last
    ? MONTHS[first]!
    : `${MONTHS[first]!.slice(0, 3)} to ${MONTHS[last]!.slice(0, 3)}`;
};

export const tripCaption = (trip: Trip) =>
  [tripMonths(trip), tripTitle(trip)].filter(Boolean).join(', ');

export type Highlight = {
  id:
    | 'new'
    | 'longest'
    | 'stay'
    | 'airport'
    | 'month'
    | 'country'
    | 'shortest'
    | 'north'
    | 'furthest';
  label: string;
  value: string;
  metric: string;
  legs: number[];
  /** Airports to name on the map. */
  places: number[];
};

export const highlights = (
  year: Year,
  distance: (km: number) => string,
): Highlight[] => {
  const rows: Highlight[] = [];
  const ids = (legs: Leg[]) => legs.map((l) => l.i);
  const codes = (legs: Leg[]) => [
    ...new Set(
      legs.flatMap((l) => [l.from, l.to].flatMap((a) => (a ? [a.id] : []))),
    ),
  ];

  if (year.fresh.length) {
    const firsts = [...new Set(year.fresh.map((s) => s.legs[0]!))];
    rows.push({
      id: 'new',
      label: year.fresh.length === 1 ? 'New airport' : 'New airports',
      value: list(
        year.fresh.map((s) => nameOf(year, s)),
        year.fresh.length > 6 ? 4 : 6,
      ),
      metric:
        year.fresh.length === 1
          ? year.fresh[0]!.countryName
          : String(year.fresh.length),
      legs: ids(firsts),
      places: year.fresh.map((s) => s.id),
    });
  }

  const routes = year.legs
    .filter(
      (l): l is Leg & { from: Place; to: Place; km: number } =>
        !!l.from && !!l.to && l.km !== null,
    )
    .sort((a, b) => b.km - a.km);
  const longest = routes[0];
  const route = (l: (typeof routes)[number]) =>
    [l.from.id, l.to.id].sort((a, b) => a - b).join();
  const several =
    routes.length === year.legs.length && new Set(routes.map(route)).size > 1;
  if (several && longest)
    rows.push({
      id: 'longest',
      label: 'Longest flight',
      value: `${nameOf(year, longest.from)} to ${nameOf(year, longest.to)}`,
      metric: distance(longest.km),
      legs: [longest.i],
      places: codes([longest]),
    });

  const away = year.base ? year.legs.filter((l) => !year.isBase(l.to)) : [];
  const stays = away
    .flatMap((l) =>
      l.nights && l.to ? [{ leg: l, at: l.to, nights: l.nights }] : [],
    )
    .sort((a, b) => b.nights - a.nights);
  // One of unknown length may have been the longest.
  const longer = (nights: number) =>
    away.some(
      (l) =>
        !l.connection &&
        l.nights === null &&
        (l.pause === null || l.pause + 1 > nights),
    );
  if (
    stays[0] &&
    stays[0].nights !== stays[1]?.nights &&
    !longer(stays[0].nights)
  ) {
    const { leg, at, nights } = stays[0];
    const trip = year.trips.find((t) => t.legs.includes(leg))!;
    rows.push({
      id: 'stay',
      label: stays.length > 1 ? 'Longest stay' : 'Stay',
      value: nameOf(year, at),
      metric: nights === 1 ? '1 night' : `${nights} nights`,
      legs: ids(trip.legs),
      places: [at.id],
    });
  }

  const [first, second] = [...year.stops].sort(
    (a, b) => b.legs.length - a.legs.length,
  );
  if (
    year.legs.every((l) => l.from && l.to) &&
    first &&
    second &&
    first.legs.length > second.legs.length
  )
    rows.push({
      id: 'airport',
      label: 'Most used airport',
      value: nameOf(year, first),
      metric: `${first.legs.length} of ${year.legs.length} flights`,
      legs: ids(first.legs),
      places: [first.id],
    });

  const months = MONTHS.map((_, m) => year.legs.filter((l) => l.month === m));
  const most = Math.max(...months.map((m) => m.length));
  const top = months.flatMap((m, i) => (m.length === most ? [i] : []));
  if (
    year.legs.every((l) => l.month !== null) &&
    most > 1 &&
    top.length < 3 &&
    year.groups.length > 1
  )
    rows.push({
      id: 'month',
      label: top.length > 1 ? 'Busiest months' : 'Busiest month',
      value: list(top.map((m) => MONTHS[m]!)),
      metric: `${most} flights${top.length > 1 ? ' each' : ''}`,
      legs: ids(top.flatMap((m) => months[m]!)),
      places: codes(top.flatMap((m) => months[m]!)),
    });

  // The rest step in where the rows above had nothing to say.
  const countries = new Map<string, Year['stops']>();
  for (const s of year.stops)
    if (s.country)
      countries.set(s.country, [...(countries.get(s.country) ?? []), s]);
  const [widest, next] = [...countries.values()].sort(
    (a, b) => b.length - a.length,
  );
  if (widest && widest.length > 2 && widest.length > (next?.length ?? 0)) {
    const inside = new Set(widest.map((s) => s.id));
    rows.push({
      id: 'country',
      label: 'Most airports in one country',
      value: widest[0]!.countryName,
      metric: `${widest.length} airports`,
      legs: ids(
        year.legs.filter(
          (l) =>
            (l.from && inside.has(l.from.id)) || (l.to && inside.has(l.to.id)),
        ),
      ),
      places: [...inside],
    });
  }

  const shortest = routes.at(-1);
  if (
    several &&
    shortest &&
    longest &&
    year.legs.length > 8 &&
    route(shortest) !== route(longest)
  )
    rows.push({
      id: 'shortest',
      label: 'Shortest flight',
      value: `${nameOf(year, shortest.from)} to ${nameOf(year, shortest.to)}`,
      metric: distance(shortest.km),
      legs: [shortest.i],
      places: codes([shortest]),
    });

  const said = new Set(
    rows
      .filter((r) => r.id === 'longest' || r.id === 'stay')
      .flatMap((r) => r.places),
  );
  const base = year.base;
  const furthest =
    base &&
    year.stops
      .map((stop) => ({ stop, km: greatCircleDistance(base, stop)! }))
      .sort((a, b) => b.km - a.km)[0];
  if (year.trips.length > 1 && base && furthest && !said.has(furthest.stop.id))
    rows.push({
      id: 'furthest',
      label: `Furthest from ${base.city}`,
      value: nameOf(year, furthest.stop),
      metric: distance(furthest.km),
      legs: ids(furthest.stop.legs),
      places: [furthest.stop.id],
    });

  const north = [...year.stops].sort((a, b) => b.lat - a.lat)[0]!;
  if (year.stops.length > 8 && north.id !== year.base?.id)
    rows.push({
      id: 'north',
      label: 'Furthest north',
      value: nameOf(year, north),
      metric: `${Math.round(Math.abs(north.lat))}° ${north.lat < 0 ? 'S' : 'N'}`,
      legs: ids(north.legs),
      places: [north.id],
    });

  return rows.slice(0, 5);
};
