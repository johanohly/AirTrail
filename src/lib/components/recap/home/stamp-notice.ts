import { layoutPassport } from '#lib/components/recap/passport/passport-layout.ts';
import {
  passportYear,
  type PassportYear,
  type PassportAirport,
} from '#lib/components/recap/passport/passport-year.ts';
import { buildYear } from '#lib/recap/recap-year.ts';
import type { FlightData } from '#lib/utils/data/data.ts';

export type StampPage = {
  stops: PassportAirport[];
  no: number;
  fresh: number[];
};

export type NewStampNotice = NonNullable<ReturnType<typeof buildStampNotice>>;

const firstVisitYears = (log: FlightData[], ids: number[]) => {
  const remaining = new Set(ids);
  const years: number[] = [];
  for (const flight of log) {
    for (const airport of [flight.from, flight.to]) {
      if (airport && remaining.delete(airport.id))
        years.push(flight.date!.getFullYear());
    }
    if (!remaining.size) break;
  }
  return years;
};
const stampPages = (year: PassportYear, ids: number[]) => {
  const book = layoutPassport(year, false);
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
  return pages;
};

export const buildStampNotice = (
  log: FlightData[],
  ids: number[],
  bulk = false,
) => {
  const years = firstVisitYears(log, ids);
  if (!years.length) return null;
  const oldest = years[0]!;
  const latest = years.at(-1)!;
  const recap = buildYear(log, latest);
  if (!recap) return null;
  const year = passportYear(recap);
  const pages = stampPages(year, ids);
  const fresh = new Set(ids);
  if (!pages.length) return null;
  const note =
    oldest === latest
      ? `In your ${latest} passport`
      : `In your passports from ${oldest} to ${latest}`;

  if (years.length > 2 || oldest !== latest || (bulk && years.length > 1)) {
    const fullest = pages.toSorted(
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
