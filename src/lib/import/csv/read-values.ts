import { parseLocalISO } from '#lib/utils/datetime/parse.ts';
import { parseDuration } from '#lib/utils/duration-text.ts';

/** Lower case, without accents and punctuation, to compare names and words. */
export const plainText = (text: string) =>
  text
    .toLowerCase()
    .replaceAll('ß', 'ss')
    .replaceAll('ø', 'o')
    .replaceAll('æ', 'ae')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

const MAX_QUOTED = 60;
/** Text from the file as it appears in a message. */
export const quoted = (text: string) => {
  const isLong = text.length > MAX_QUOTED;
  return isLong ? `“${text.slice(0, MAX_QUOTED)}…”` : `“${text}”`;
};

/** What the three numbers of a date such as 03/04/2010 mean. */
export type DateOrder = 'dmy' | 'mdy' | 'ymd';
const DATE_ORDERS: readonly DateOrder[] = ['dmy', 'mdy', 'ymd'];

/** A time of day. `zone` is `Z` or an offset when the text itself has one. */
export type ClockTime = {
  time: string;
  zone: string | null;
  /** For `08:05+1`, an arrival on the next day. */
  addDays: number;
};
type DateText = { date: string; clock: ClockTime | null };

const MONTH_NAMES = [
  'jan january januar janvier enero ene januari',
  'feb february februar fevrier fev febrero',
  'mar march marz maerz mrz mars marzo marts',
  'apr april avril avr abril abr',
  'may mai mayo maj',
  'jun june juni juin junio',
  'jul july juli juillet juil julio',
  'aug august aout agosto ago',
  'sep sept september septembre septiembre set',
  'oct october okt oktober octobre octubre',
  'nov november novembre noviembre',
  'dec december dez dezember decembre diciembre dic',
];
const MONTHS = new Map(
  MONTH_NAMES.flatMap((names, index) =>
    names.split(' ').map((name) => [name, index + 1] as const),
  ),
);

const pad = (value: number) => String(value).padStart(2, '0');

/** The ISO date, or null for a day that doesn't exist. */
export const realDate = (
  year: number,
  month: number,
  day: number,
): string | null => {
  if (!(year >= 1900 && year <= 2100)) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day
    ? `${year}-${pad(month)}-${pad(day)}`
    : null;
};

const SPELLED_DATE = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'long',
  timeZone: 'UTC',
});

/** `3 April 2010`, which can't be mistaken for the 4th of March. */
export const spellDate = (date: string) =>
  SPELLED_DATE.format(new Date(`${date}T00:00:00Z`));

/** `10` is 2010, and `85` is 1985: later than next year is the last century. */
export const fullYear = (text: string) => {
  const year = Number(text);
  if (text.length !== 2) return year;
  return year <= (new Date().getFullYear() % 100) + 1
    ? 2000 + year
    : 1900 + year;
};

export const readMonth = (text: string): number | null => {
  const month = /^\d{1,2}$/.test(text)
    ? Number(text)
    : MONTHS.get(plainText(text));
  return month && month <= 12 ? month : null;
};

/* The parts of a time such as `7:10 pm +01:00 (+1)`, in this order. */
const CLOCK = /^(\d{1,2})[:.h]?(\d{2})(?::(\d{2})(?:\.\d+)?)?/i;
const PERIOD = /^(?:([ap])\.?m\.?|uhr|hrs?|h)/i;
const ZONE = /^(?:Z|UTC|[+-]\d{2}:?\d{2})/i;
const DAYS_LATER = /^\(?\+(\d)\)?$/;

/** What `part` matches at the start of a text, and the text behind it. */
const takePart = (text: string, part: RegExp) => {
  const match = part.exec(text);
  return { match, rest: text.slice(match?.[0].length ?? 0).trimStart() };
};

const readZone = (text: string | undefined) => {
  if (!text) return null;
  return /^[+-]/.test(text) ? text : 'Z';
};

export const readTime = (text: string): ClockTime | null => {
  const clock = takePart(text.trim(), CLOCK);
  if (!clock.match) return null;
  const suffix = takePart(clock.rest, PERIOD);
  const zone = takePart(suffix.rest, ZONE);
  const daysLater = DAYS_LATER.exec(zone.rest);
  if (zone.rest && !daysLater) return null;

  const [, hourText, minute, second = '00'] = clock.match;
  const period = suffix.match?.[1];
  let hour = Number(hourText);
  if (period?.toLowerCase() === 'p' && hour < 12) hour += 12;
  if (period?.toLowerCase() === 'a' && hour === 12) hour = 0;
  if (hour > 23 || Number(minute) > 59 || Number(second) > 59) return null;
  return {
    time: `${pad(hour)}:${minute}:${second}`,
    zone: readZone(zone.match?.[0]),
    addDays: Number(daysLater?.[1] ?? 0),
  };
};

type DateParts = [string, string, string];

/** `Feb 17 2010`, `17 Feb 2010` or `2010 Feb 17`. */
const readNamedMonth = ([a, b, c]: DateParts, named: number): string | null => {
  if (named === 2) return null;
  let [day, year] = named === 0 ? [b, c] : [a, c];
  if (named === 1 && a.length === 4) [day, year] = [c, a];
  if (!/^\d{1,2}$/.test(day) || !/^(?:\d{2}|\d{4})$/.test(year)) return null;
  const month = MONTHS.get(named === 0 ? a : b)!;
  return realDate(fullYear(year), month, Number(day));
};

const readNumericDay = (
  [a, b, c]: DateParts,
  order: DateOrder | null,
): string | null => {
  if (![a, b, c].every((part) => /^\d{1,4}$/.test(part))) return null;
  if (a.length === 4) return realDate(+a, +b, +c);
  if (a.length > 2 || b.length > 2 || (c.length !== 2 && c.length !== 4))
    return null;
  if (order === 'dmy') return realDate(fullYear(c), +b, +a);
  if (order === 'mdy') return realDate(fullYear(c), +a, +b);
  // Nobody writes a year as one digit or this order without the zeros.
  return order === 'ymd' && [a, b, c].every((part) => part.length === 2)
    ? realDate(fullYear(a), +b, +c)
    : null;
};

const readDay = (text: string, order: DateOrder | null): string | null => {
  // `09:25:00` is a time, not the 25th of September.
  if (text.includes(':')) return null;
  const compact = /^(\d{4})(\d{2})(\d{2})$/.exec(text);
  if (compact)
    return realDate(+compact[1]!, Number(compact[2]), Number(compact[3]));

  const parts = plainText(text)
    .replace(/\b(\d{1,2})(?:st|nd|rd|th|er)\b/g, '$1')
    .split(' ')
    .filter((part) => part !== 'de');
  // A weekday can come first.
  if (parts.length === 4 && /^\p{L}+$/u.test(parts[0]!)) parts.shift();
  const [a, b, c] = parts;
  if (!a || !b || !c || parts.length !== 3) return null;

  const named = parts.findIndex((part) => MONTHS.has(part));
  return named === -1
    ? readNumericDay([a, b, c], order)
    : readNamedMonth([a, b, c], named);
};

/** Between a date and its time: `2010-02-17T07:10` or `17.02.2010, 07:10`. */
const BEFORE_TIME = /[T\s,]/i;
const TIME_BEHIND_DATE = /[T\s,]\d{1,2}:\d{2}/i;

/** The time behind a date. After a space, it can only go on with am or pm. */
const readTimeBehind = (text: string): ClockTime | null => {
  const [, period, ...more] = text.split(/\s+/);
  if (more.length || (period && !/^[ap]\.?m\.?$/i.test(period))) return null;
  return readTime(text);
};

/** A date, with the time behind it if there is one. */
export const readDate = (
  text: string,
  order: DateOrder | null,
): DateText | null => {
  const trimmed = text.trim();
  const timeAt = trimmed.search(TIME_BEHIND_DATE);
  if (timeAt === -1) {
    const date = readDay(trimmed, order);
    return date ? { date, clock: null } : null;
  }

  const clock = readTimeBehind(trimmed.slice(timeAt + 1));
  if (!clock) return null;
  let dayEnd = timeAt;
  while (dayEnd > 0 && BEFORE_TIME.test(trimmed[dayEnd - 1]!)) dayEnd--;
  const date = readDay(trimmed.slice(0, dayEnd), order);
  return date ? { date, clock } : null;
};

/** A date in whichever order fits, to tell dates from other text. */
export const readAnyDate = (text: string): DateText | null => {
  for (const order of DATE_ORDERS) {
    const date = readDate(text, order);
    if (date) return date;
  }
  return null;
};

/*
 * The orders that read the most of a column's dates. Several only remain when
 * the dates themselves can't settle it, and then `example` is a date that
 * means something else in each.
 */
export const possibleOrders = (
  values: readonly string[],
): {
  orders: DateOrder[];
  example: string | null;
  /** Dates such as 2010-02-17 read the same in any order and decide nothing. */
  decided: boolean;
} => {
  const readings = [...new Set(values)].map((text) => ({
    text,
    dates: DATE_ORDERS.map((order) => readDate(text, order)?.date ?? null),
  }));
  const counts = DATE_ORDERS.map(
    (_, index) => readings.filter(({ dates }) => dates[index]).length,
  );
  const most = Math.max(...counts);
  const best = DATE_ORDERS.map((_, index) => index).filter(
    (index) => most > 0 && counts[index] === most,
  );
  const example = readings.find(({ dates }) => {
    const found = best.map((index) => dates[index]);
    return found.every(Boolean) && new Set(found).size > 1;
  });
  return {
    orders: (example ? best : best.slice(0, 1)).map((i) => DATE_ORDERS[i]!),
    example: example?.text ?? null,
    decided: best.length === 1,
  };
};

export const addDays = (date: string, days: number) =>
  new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);

/** The moment of a local time in `timeZone`, unless the text has its own. */
export const toInstant = (date: string, clock: ClockTime, timeZone: string) => {
  const day = addDays(date, clock.addDays);
  return parseLocalISO(
    `${day}T${clock.time}${clock.zone ?? ''}`,
    timeZone,
  ).getTime();
};

type Mark = ',' | '.';

/** What a comma and a point mean in the numbers of a column. */
export type DecimalMarks = Record<Mark, 'decimal' | 'thousands' | null>;

const ONE_MARK = /^[+-]?(\d+)([.,])(\d+)$/;
/** `1,5` can only be a decimal. `1,234` can be either. */
const isSurelyDecimal = (whole: string, fraction: string) =>
  fraction.length !== 3 || whole.length > 3 || whole === '0';

const GROUPED =
  /^([+-]?)(\d{1,3}(?:([.,' ])\d{3})(?:\3\d{3})*)(?:([.,])(\d+))?$/;

export const decimalMarks = (
  values: readonly string[],
  separator: string,
): DecimalMarks => {
  const decimals = new Set<string>();
  const thousands = new Set<string>();
  for (const value of values) {
    const single = ONE_MARK.exec(value.trim());
    if (single && isSurelyDecimal(single[1]!, single[3]!))
      decimals.add(single[2]!);
    // `1,234.50` and `1.234.567` show what the marks stand for.
    const grouped = single ? null : GROUPED.exec(value.trim());
    if (grouped) thousands.add(grouped[3]!);
    if (grouped?.[4]) decimals.add(grouped[4]);
  }

  const roleOf = (mark: Mark, other: Mark, isUsual: boolean) => {
    if (decimals.has(mark) && thousands.has(mark)) return null;
    if (decimals.has(mark)) return 'decimal';
    if (thousands.has(mark) || decimals.has(other)) return 'thousands';
    return isUsual ? 'decimal' : null;
  };
  const comma = roleOf(',', '.', separator === ';');
  const point = roleOf('.', ',', separator === ',');
  return {
    ',': comma ?? (separator === ',' && !decimals.size ? 'thousands' : null),
    '.': point,
  };
};

/** The number, `unclear` when it can be read in two ways, or null. */
export const readNumber = (
  text: string,
  marks: DecimalMarks,
): number | 'unclear' | null => {
  const value = text
    .trim()
    .replaceAll(/[\u00a0\u2009\u202f]/g, ' ')
    .replaceAll('\u2212', '-')
    .replaceAll('\u2019', "'");
  if (/^[+-]?\d+$/.test(value)) return Number(value);

  const single = ONE_MARK.exec(value);
  if (single) {
    const mark = single[2] as Mark;
    const role = isSurelyDecimal(single[1]!, single[3]!)
      ? 'decimal'
      : marks[mark];
    if (!role) return 'unclear';
    return Number(value.replace(mark, role === 'decimal' ? '.' : ''));
  }

  const grouped = GROUPED.exec(value);
  if (!grouped || grouped[3] === grouped[4]) return null;
  const [, sign, whole, group, , fraction = '0'] = grouped;
  return Number(`${sign}${whole!.replaceAll(group!, '')}.${fraction}`);
};

/** Whether a column has durations such as `1.5`, so that a `2` is hours too. */
export const hasDecimalHours = (
  values: readonly string[],
  marks: DecimalMarks,
) =>
  values.some((value) => {
    const number = readNumber(value, marks);
    return typeof number === 'number' && !Number.isInteger(number);
  });

/** Minutes, or `unclear` for a number that can be hours or minutes. */
export const readDuration = (
  text: string,
  { marks, inHours }: { marks: DecimalMarks; inHours: boolean },
): number | 'unclear' | null => {
  const minutes = parseDuration(text);
  if (minutes !== null) return minutes;
  const number = readNumber(text, marks);
  if (number === null || number === 'unclear') return number;
  if (number < 0) return null;
  return number === 0 || inHours ? Math.round(number * 60) : 'unclear';
};

const YES = new Set('yes y true 1 x ja j oui si vrai wahr sand'.split(' '));
const NO = new Set('no n false 0 nein non nej faux falsch falsk'.split(' '));

export const readYesNo = (text: string): boolean | null => {
  if (/^[✓✔]$/.test(text.trim())) return true;
  const word = plainText(text);
  if (YES.has(word)) return true;
  return NO.has(word) ? false : null;
};

/** Whether the text is a date, a time or a number rather than a name. */
export const looksLikeValue = (text: string) =>
  readAnyDate(text) !== null ||
  readTime(text) !== null ||
  parseDuration(text) !== null ||
  readNumber(text, { ',': 'decimal', '.': 'decimal' }) !== null;
