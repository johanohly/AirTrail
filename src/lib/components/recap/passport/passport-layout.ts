import type { PassportAirport, PassportYear } from './passport-year';

export type Section = 'photo' | 'stamps' | 'countries' | 'sky';
export const SECTIONS: Section[] = ['photo', 'stamps', 'countries', 'sky'];

export type CountryCell = {
  country: string;
  name: string;
  stops: PassportAirport[];
  /** How much of the page it takes. */
  size: 'full' | 'half' | 'quarter';
};

export type Page = { no: number | null; section: Section | null } & (
  | { kind: 'cover' | 'photo' | 'blank' }
  /** The inside of the cover, front or back. */
  | { kind: 'endpaper'; closing?: boolean }
  | { kind: 'stamps'; stops: PassportAirport[] }
  | { kind: 'countries'; cells: CountryCell[] }
  | { kind: 'sky'; part: 'left' | 'right' | 'whole' }
);

export type Leaf = { front: Page; back: Page; rigid: boolean };

export type PassportLayout = {
  leaves: Leaf[];
  /** The last page on the right, glued to the back cover. */
  end: Page;
  /** How many pages are numbered. */
  count: number;
  /** How many leaves are turned when each section starts. */
  starts: Partial<Record<Section, number>>;
};

const PER_PAGE = 6;

export const skyLegs = (year: Pick<PassportYear, 'legs'>) =>
  year.legs.flatMap(({ i, from, to, month, sky }) =>
    sky && from && to && month !== null ? [{ i, from, to, month, ...sky }] : [],
  );

/*
 * The sky needs departure times. With fewer than two there is nothing to
 * compare, and when most flights lack one the spread would pass a few evenings
 * off as the year. The book then ends with its countries.
 */
export const hasSky = (year: Pick<PassportYear, 'legs'>) => {
  const timed = skyLegs(year).length;
  return timed >= 2 && timed * 2 >= year.legs.length;
};

const chunk = <T>(items: T[], size: number) =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, i) =>
    items.slice(i * size, i * size + size),
  );

type Group = Omit<CountryCell, 'size'>;

const packRows = (groups: Group[], wide: Set<string>): CountryCell[][] => {
  const rows: CountryCell[][] = [];
  let open: CountryCell[] | null = null;
  for (const g of groups) {
    if (wide.has(g.country)) {
      rows.push([{ ...g, size: 'half' }]);
      continue;
    }
    const cell: CountryCell = { ...g, size: 'quarter' };
    if (open) {
      open.push(cell);
      open = null;
    } else {
      open = [cell];
      rows.push(open);
    }
  }
  return rows;
};

const toPages = (rows: CountryCell[][]): CountryCell[][] =>
  chunk(rows, 2).map((page) => {
    const cells = page.flat();
    // Countries left alone on a page grow into the room they have.
    if (cells.length === 1) return [{ ...cells[0]!, size: 'full' }];
    if (page.length === 1) return cells.map((c) => ({ ...c, size: 'half' }));
    return page.flatMap((row) =>
      row.length === 1 ? [{ ...row[0]!, size: 'half' as const }] : row,
    );
  });

const roomyPages = (groups: Group[], own: Set<string>) => {
  const pages: CountryCell[][] = [];
  let open: CountryCell[] | null = null;
  for (const g of groups) {
    if (own.has(g.country)) {
      pages.push([{ ...g, size: 'full' }]);
    } else if (open) {
      open.push({ ...g, size: 'half' });
      open = null;
    } else {
      open = [{ ...g, size: 'half' }];
      pages.push(open);
    }
  }
  return pages.map((p) =>
    p.length === 1 ? [{ ...p[0]!, size: 'full' as const }] : p,
  );
};
const ROOMY = 8;

/*
 * Lays the countries out, on an even or odd number of pages when asked. A
 * country with more airports is the first to be given more room for that.
 */
export const countryPages = (
  stops: PassportAirport[],
  parity: 0 | 1 | null = null,
): CountryCell[][] => {
  const byCountry = new Map<string, Group>();
  for (const s of stops) {
    if (!s.country) continue;
    const group = byCountry.get(s.country) ?? {
      country: s.country,
      name: s.countryName,
      stops: [],
    };
    group.stops.push(s);
    byCountry.set(s.country, group);
  }
  const groups = [...byCountry.values()];
  const fits = (pages: CountryCell[][]) =>
    parity === null || pages.length % 2 === parity;
  const bySize = [...groups].sort((a, b) => b.stops.length - a.stops.length);

  if (groups.length <= ROOMY) {
    let first: CountryCell[][] | null = null;
    for (let full = 0; full <= groups.length; full++) {
      const own = new Set(bySize.slice(0, full).map((g) => g.country));
      const done = roomyPages(groups, own);
      first ??= done;
      if (fits(done)) return done;
    }
    return first!;
  }

  const least = groups.filter((g) => g.stops.length > 2).length;
  const plain = toPages(
    packRows(groups, new Set(bySize.slice(0, least).map((g) => g.country))),
  );
  for (let n = least; n <= groups.length; n++) {
    const pages = toPages(
      packRows(groups, new Set(bySize.slice(0, n).map((g) => g.country))),
    );
    if (fits(pages)) return pages;
  }
  return plain;
};

const COVER: Page = { kind: 'cover', no: null, section: null };
const ENDPAPER: Page = { kind: 'endpaper', no: null, section: null };

/*
 * The book for a year. As a spread, pages lie side by side and odd ones are on
 * the right, so the sky needs an even page to start on. On a phone one page
 * shows at a time and none of that matters.
 */
export const layoutPassport = (
  year: PassportYear,
  single: boolean,
): PassportLayout => {
  const sky = hasSky(year);
  const stamps = chunk(year.stops, PER_PAGE);
  const body: Page[] = [{ kind: 'photo', no: 0, section: 'photo' }];
  for (const stops of stamps)
    body.push({ kind: 'stamps', stops, no: 0, section: 'stamps' });
  const parity = single ? null : ((stamps.length % 2) as 0 | 1);
  for (const cells of countryPages(year.stops, parity))
    body.push({ kind: 'countries', cells, no: 0, section: 'countries' });

  if (!single && body.length % 2 === 0)
    // Passports have room to spare too.
    body.push({ kind: 'blank', no: 0, section: null });
  if (sky && single)
    body.push({ kind: 'sky', part: 'whole', no: 0, section: 'sky' });
  if (sky && !single)
    body.push(
      { kind: 'sky', part: 'left', no: 0, section: 'sky' },
      { kind: 'sky', part: 'right', no: 0, section: 'sky' },
    );
  const pages = body.map((p, i) => ({ ...p, no: i + 1 }));

  const leaves: Leaf[] = [{ front: COVER, back: ENDPAPER, rigid: true }];
  if (single)
    for (const front of pages.slice(0, -1))
      leaves.push({
        front,
        back: { kind: 'blank', no: null, section: front.section },
        rigid: false,
      });
  else
    for (const [front, back] of chunk(pages.slice(0, -1), 2))
      leaves.push({ front: front!, back: back!, rigid: false });

  const starts: PassportLayout['starts'] = {};
  pages.forEach((p, i) => {
    if (p.section && starts[p.section] === undefined)
      starts[p.section] = single ? i + 1 : Math.floor((i + 1) / 2) + 1;
  });
  return { leaves, end: pages.at(-1)!, count: pages.length, starts };
};

export const turnedAt = (book: PassportLayout, id: number): number | null => {
  const has = (p: Page) =>
    p.kind === 'stamps' && p.stops.some((s) => s.id === id);
  const leaf = book.leaves.findIndex((l) => has(l.front) || has(l.back));
  if (leaf < 0) return has(book.end) ? book.leaves.length : null;
  return has(book.leaves[leaf]!.front) ? leaf : leaf + 1;
};

export const faceOf = (
  book: PassportLayout,
  leaf: number,
  side: 'front' | 'back',
): Page => {
  const turning = book.leaves[leaf];
  if (turning) return turning[side];
  if (leaf > book.leaves.length)
    return { kind: 'endpaper', closing: true, no: null, section: null };
  return side === 'front'
    ? book.end
    : { kind: 'blank', no: null, section: book.end.section };
};

export const pagesAt = (
  book: PassportLayout,
  turned: number,
  single: boolean,
) => {
  const right = book.leaves[turned]?.front ?? book.end;
  if (single || !turned) return [right];
  return [book.leaves[turned - 1]!.back, right];
};

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

export const describe = (page: Page, year: PassportYear): string => {
  switch (page.kind) {
    case 'cover':
      return `Cover. Passport ${year.label}`;
    case 'endpaper':
      return page.closing
        ? 'Inside of the back cover'
        : 'Inside of the cover, with the contents';
    case 'blank':
      return 'Empty page';
    case 'photo': {
      const home = year.base ? `Home airport ${year.base.city}, ` : '';
      return `Photo page. ${home}${plural(year.legs.length, 'flight')}, ${plural(year.stops.length, 'airport')}, ${year.fresh.length} of them new`;
    }
    case 'stamps':
      return `Stamps: ${page.stops
        .map((s) => `${s.city}${s.first ? ', new' : ''}`)
        .join('; ')}`;
    case 'countries':
      return `Countries: ${page.cells
        .map((c) => `${c.name} with ${c.stops.map((s) => s.city).join(', ')}`)
        .join('; ')}`;
    case 'sky':
      return `The sky on ${plural(skyLegs(year).length, 'flight')}, from takeoff to landing`;
  }
};

export const describePages = (pages: Page[], count: number) => {
  const numbers = pages.flatMap((page) => (page.no ? [page.no] : []));
  if (!numbers.length) return 'Cover';
  if (numbers.length > 1) return `Pages ${numbers.join(' and ')} of ${count}`;
  return `Page ${numbers[0]} of ${count}`;
};

export const pagesToShare = (pages: Page[]) => {
  // Both halves of the sky are one picture.
  const sky = pages.findIndex((page) => page.kind === 'sky');
  return pages.filter(
    (page, index) =>
      !['cover', 'endpaper', 'blank'].includes(page.kind) &&
      (page.kind !== 'sky' || index === sky),
  );
};
