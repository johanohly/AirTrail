import { describe, expect, it } from 'vitest';

import { sectionTabs } from '#lib/components/recap/passport/page-turn/section-tabs.ts';

import {
  countryPages,
  hasSky,
  pagesAt,
  layoutPassport,
  turnedAt,
} from './passport-layout';
import type {
  PassportFlight,
  PassportAirport,
  PassportYear,
} from './passport-year';

const stop = (code: string, country: string) =>
  ({
    id: Number(code.slice(1)),
    code,
    country,
    countryName: country,
    city: code,
    lat: 1,
    lon: 2,
    first: false,
    transit: false,
  }) satisfies PassportAirport;

const year = (stops: PassportAirport[], timed: boolean[]) =>
  ({
    label: 2025,
    base: null,
    fresh: [],
    stops,
    legs: timed.map(
      (t, i) =>
        ({
          i,
          month: 1,
          from: stops[0] ?? stop('A1', 'DK'),
          to: stops[1] ?? stop('A2', 'SE'),
          km: 100,
          sky: t ? { minutes: 35, elevations: [0, 1] } : null,
        }) satisfies PassportFlight,
    ),
  }) satisfies PassportYear;

const places = (n: number, perCountry = 1) =>
  Array.from({ length: n }, (_, i) =>
    stop(`A${i}`, `C${Math.floor(i / perCountry)}`),
  );

describe('hasSky', () => {
  it('needs two flights with a departure time', () => {
    expect(hasSky(year([], [true]))).toBe(false);
    expect(hasSky(year([], [true, true]))).toBe(true);
  });

  it('needs a time on at least half of the flights', () => {
    expect(hasSky(year([], [true, true, false, false]))).toBe(true);
    expect(hasSky(year([], [true, true, false, false, false]))).toBe(false);
  });
});

describe('layoutPassport', () => {
  const sizes = [1, 2, 3, 5, 6, 7, 8, 9, 13, 25, 55, 300];

  it.each(sizes)('puts the sky across a spread with %i airports', (n) => {
    for (const per of [1, 2, 3]) {
      const book = layoutPassport(year(places(n, per), [true, true]), false);
      expect(book.count % 2).toBe(1);
      expect(book.end).toMatchObject({ kind: 'sky', part: 'right' });
      expect(book.leaves.at(-1)!.back).toMatchObject({
        kind: 'sky',
        part: 'left',
      });
      expect(book.starts.sky).toBe(book.leaves.length);
    }
  });

  it('ends with the countries when the sky is left out', () => {
    const book = layoutPassport(year(places(8), [false, false]), false);
    expect(book.starts.sky).toBeUndefined();
    expect(book.end.kind).toBe('countries');
  });

  it('shows one page at a time on a phone, without empty pages', () => {
    const book = layoutPassport(year(places(1), [true, true]), true);
    expect([...book.leaves.map((l) => l.front.kind), book.end.kind]).toEqual([
      'cover',
      'photo',
      'stamps',
      'countries',
      'sky',
    ]);
    expect(book.starts).toEqual({ photo: 1, stamps: 2, countries: 3, sky: 4 });
  });

  it('keeps every airport and country exactly once', () => {
    for (const n of sizes) {
      const stops = places(n, 2);
      const cells = countryPages(stops, 1).flat();
      expect(cells.flatMap((c) => c.stops.map((s) => s.code)).sort()).toEqual(
        stops.map((s) => s.code).sort(),
      );
    }
  });
});

describe('sectionTabs', () => {
  it('puts a tab on the sheet with the first page of its section', () => {
    for (const n of [1, 2, 7, 8, 25, 55]) {
      const book = layoutPassport(year(places(n, 2), [true, true]), false);
      for (const { section, leaf } of sectionTabs(book, 561)) {
        const sheet = book.leaves[leaf]!;
        expect([sheet.front.section, sheet.back.section]).toContain(section);
        for (const before of book.leaves.slice(0, leaf))
          expect([before.front.section, before.back.section]).not.toContain(
            section,
          );
        // Open at the section, its sheet is the top one on either side.
        const turned = book.starts[section]!;
        expect([turned - 1, turned]).toContain(leaf);
      }
    }
  });

  it('keeps a tab on the last page, which never turns', () => {
    const book = layoutPassport(year(places(1), [false]), false);
    const last = sectionTabs(book, 561).at(-1)!;
    expect(last.section).toBe('countries');
    expect(last.leaf).toBe(book.leaves.length);
  });

  it('gives each tab its own place on the edge', () => {
    const book = layoutPassport(year(places(9), [true, true]), false);
    const tops = (height: number) =>
      sectionTabs(book, height).map((t) => t.top);
    expect(tops(561)).toEqual([62, 166, 270]);
    // On a small phone on its side.
    expect(tops(343)).toEqual([23, 127, 231]);
  });
});

describe('turnedAt', () => {
  it('opens the book where a stamp is in view', () => {
    const y = year(places(20), [true, true]);
    for (const single of [true, false]) {
      const book = layoutPassport(y, single);
      for (const { id } of y.stops) {
        const at = turnedAt(book, id)!;
        expect(
          pagesAt(book, at, single).some(
            (p) => p.kind === 'stamps' && p.stops.some((s) => s.id === id),
          ),
        ).toBe(true);
      }
      expect(turnedAt(book, -1)).toBeNull();
    }
  });
});
