import type { PassportYear } from '#lib/components/recap/passport/passport-year.ts';
import type { RecapAirport } from '#lib/recap/types.ts';
import { convertDistance } from '#lib/utils/preferences/index.ts';
import type { Preferences } from '#lib/zod/user.ts';

export const COLS = 44;
/** Lines the code gets before it has to say less about distance. */
const LINES = 3;
/** Lines it may grow to after that, so that a full year is still whole. */
const MOST_LINES = 6;
const STEPS = [50, 100, 250, 500, 1000, 2000];
/** These leave most flights a single arrow, which no longer says how far. */
const COARSE = [5000, 10000, 20000];

export type Run = { text: string; kind: 'code' | 'new' | 'fly' | 'pad' };

const write = (
  year: PassportYear,
  prefs: Pick<Preferences, 'distanceUnit'>,
  step: number,
  limit: number,
) => {
  const fresh = new Set(year.fresh.map((s) => s.id));
  const lines: Run[][] = [[]];
  let used = 0;
  let count = 0;
  const put = (text: string, kind: Run['kind']) => {
    if (used === COLS) {
      lines.push([]);
      used = 0;
    }
    lines.at(-1)!.push({ text, kind });
    used += text.length;
  };
  const pad = () => {
    if (used < COLS) put('>'.repeat(COLS - used), 'pad');
  };
  const code = (place: RecapAirport | null) => {
    const text = place?.code.slice(0, 8) || '???';
    if (COLS - used < text.length) pad();
    put(text, place && fresh.delete(place.id) ? 'new' : 'code');
  };
  for (const leg of year.legs) {
    const row = lines.length;
    const runs = lines.at(-1)!.length;
    const before = used;
    if (!count || !leg.from || leg.from.id !== year.legs[count - 1]!.to?.id) {
      if (count) put('/', 'pad');
      code(leg.from);
    }
    if (leg.km === null) put('·', 'fly');
    else {
      let arrows = Math.max(
        1,
        Math.round(convertDistance(leg.km, prefs) / step),
      );
      while (arrows > 0 && lines.length <= limit) {
        const n = Math.min(arrows, COLS - used || COLS);
        put('>'.repeat(n), 'fly');
        arrows -= n;
      }
    }
    code(leg.to);
    if (lines.length > limit) {
      lines.length = row;
      lines.at(-1)!.length = runs;
      used = before;
      break;
    }
    count++;
  }
  pad();
  return { lines, count };
};

/*
 * The machine-readable lines: every airport in the order it was flown, with
 * arrows for the distance between. An arrow is worth as little as fits three
 * lines. A year too full for that gets fewer arrows and more lines, and is only
 * cut short when even those run out.
 */
export const passportCode = (
  year: PassportYear,
  prefs: Pick<Preferences, 'distanceUnit'>,
) => {
  const whole = (code: { count: number }) => code.count === year.legs.length;
  for (const step of STEPS) {
    const code = write(year, prefs, step, LINES);
    if (whole(code)) return { ...code, step };
  }
  const codes = COARSE.map((step) => write(year, prefs, step, MOST_LINES));
  return { ...(codes.find(whole) ?? codes.at(-1)!), step: null };
};
