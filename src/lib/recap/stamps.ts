import { passportYear, type Stop } from './book/data';
import { planBook } from './book/plan';
import { buildYear } from './data';
import type { FlightData } from '#lib/utils/data/data.ts';

export type StampPage = {
  stops: Stop[];
  no: number;
  fresh: number[];
};

export type Moment = NonNullable<ReturnType<typeof momentFor>>;

export const momentFor = (log: FlightData[], ids: number[], bulk = false) => {
  const remaining = new Set(ids);
  const years: number[] = [];
  for (const flight of log) {
    for (const airport of [flight.from, flight.to]) {
      if (airport && remaining.delete(airport.id))
        years.push(flight.date!.getFullYear());
    }
    if (!remaining.size) break;
  }
  if (!years.length) return null;
  const oldest = years[0]!;
  const latest = years.at(-1)!;
  const recap = buildYear(log, latest);
  if (!recap) return null;
  const year = passportYear(recap);
  const book = planBook(year, false);
  const pages: StampPage[] = [];
  const fresh = new Set(ids);
  for (const page of [
    ...book.leaves.flatMap((l) => [l.front, l.back]),
    book.end,
  ]) {
    if (page.kind !== 'stamps' || !page.no) continue;
    const marks = page.stops.map((s) => s.id).filter((id) => fresh.has(id));
    if (marks.length)
      pages.push({ stops: page.stops, no: page.no, fresh: marks });
  }
  if (!pages.length) return null;
  const note =
    oldest === latest
      ? `In your ${latest} passport`
      : `In your passports from ${oldest} to ${latest}`;

  if (years.length > 2 || oldest !== latest || (bulk && years.length > 1)) {
    const fullest = pages.sort(
      (a, b) => b.fresh.length - a.fresh.length || b.no - a.no,
    )[0]!;
    return {
      kind: 'count' as const,
      year,
      pages: [fullest],
      title: `${years.length} new stamps`,
      note,
      id: fullest.fresh[0]!,
    };
  }
  const pressed = year.stops.flatMap((s, i) =>
    fresh.has(s.id) ? [{ city: s.city, id: s.id, n: i + 1 }] : [],
  );
  return {
    kind: 'press' as const,
    year,
    pages,
    title: `${pressed.length > 1 ? 'Stamps' : 'Stamp'} ${pressed.map((p) => p.n).join(' and ')}: ${pressed.map((p) => p.city).join(' and ')}`,
    note,
    id: pressed[0]!.id,
  };
};
