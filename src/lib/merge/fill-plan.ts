import {
  fillAction,
  sameMinute,
  type FillReport,
  type FillReportEntry,
} from '#lib/api/v1/fill-report.ts';

/*
 * The one set of rules for merging values from a source (a track or a flight
 * lookup) into a flight. The flight form uses it to find the conflicts it asks
 * the user about, and the API to fill and report, so the two can't disagree
 * about what counts as empty, equal or out of order. Callers convert their own
 * values first: times to UTC ISO instants, airports, airlines and aircraft to
 * `{ id, name }`.
 */

/** An airport, airline or aircraft. One without an id (not saved yet) matches by name. */
export type FillEntity = { id: number | null; name: string };

const sameEntity = (a: FillEntity, b: FillEntity) =>
  a.id !== null || b.id !== null ? a.id === b.id : a.name === b.name;

type Side<T> = T | null | undefined;

export type FillInput<F extends string> =
  | { field: F; kind: 'text'; current: Side<string>; proposed: Side<string> }
  | {
      field: F;
      kind: 'time';
      /** UTC ISO instants. */
      current: Side<string>;
      proposed: Side<string>;
      /**
       * `current` is set but isn't an instant (a time typed without its date):
       * it counts as set, never equals the source and isn't ordered.
       */
      unreadable?: boolean;
      /** Why the source has no value, reported as `skipped`. */
      skipReason?: string;
    }
  | {
      field: F;
      kind: 'entity';
      current: Side<FillEntity>;
      proposed: Side<FillEntity>;
    };

/** Time pairs whose end can't come before their start. */
export const ORDERED_TIME_FIELDS = [
  ['departure', 'arrival'],
  ['departureScheduled', 'arrivalScheduled'],
  ['takeoffActual', 'landingActual'],
] as const;

export type FillPlan<F extends string> = {
  report: FillReport<F>;
  /** The fields to write the proposed value to, in input order. */
  writes: F[];
};

const text = (value: Side<string>) => value?.trim() || null;

/** Floors an instant to the minute: the form and the database keep minutes. */
export const toMinute = (date: Date) =>
  new Date(Math.floor(date.getTime() / 60_000) * 60_000).toISOString();

const entry = <F extends string>(
  input: FillInput<F>,
  overwrite: readonly string[],
): FillReportEntry | null => {
  const decide = (
    current: string | null,
    proposed: string,
    equal: boolean,
  ) => ({
    current,
    proposed,
    action: fillAction({
      empty: current === null,
      equal,
      overwrite: overwrite.includes(input.field),
    }),
  });

  switch (input.kind) {
    case 'text': {
      const current = text(input.current);
      const proposed = text(input.proposed);
      if (!proposed) return null;
      return decide(current, proposed, current === proposed);
    }
    case 'time': {
      const current = text(input.current);
      const proposed = text(input.proposed);
      if (!proposed) {
        return input.skipReason
          ? {
              current,
              proposed: null,
              action: 'skipped',
              reason: input.skipReason,
            }
          : null;
      }
      return decide(
        current,
        proposed,
        current !== null && !input.unreadable && sameMinute(current, proposed),
      );
    }
    case 'entity': {
      const { current, proposed } = input;
      if (!proposed) return null;
      return decide(
        current?.name ?? null,
        proposed.name,
        !!current && sameEntity(current, proposed),
      );
    }
  }
};

const instant = (value: string | null | undefined) => {
  const at = value ? Date.parse(value) : NaN;
  return Number.isNaN(at) ? null : at;
};

/**
 * Decides, for each field the source offers, whether it is `filled` (empty),
 * `unchanged` (equal; times to the minute), `kept` (differs) or `overwritten`
 * (differs and listed in `overwrite`), or `skipped` when the source has no
 * usable value. Fields the source has nothing for are left out. Then, for each
 * `[start, end]` pair in `ordered`, writes that would put the end before the
 * start are `skipped` with reason `order`, since the flight couldn't be saved.
 */
export const planFill = <F extends string>(
  inputs: readonly FillInput<F>[],
  {
    overwrite = [],
    ordered = [],
  }: {
    overwrite?: readonly F[];
    ordered?: readonly (readonly [F, F])[];
  } = {},
): FillPlan<F> => {
  const report: FillReport<F> = {};
  const byField = new Map(inputs.map((input) => [input.field, input]));
  for (const input of inputs) {
    const result = entry(input, overwrite);
    if (result) report[input.field] = result;
  }
  const writes = (field: F) => {
    const action = report[field]?.action;
    return action === 'filled' || action === 'overwritten';
  };

  for (const [start, end] of ordered) {
    const value = (field: F) => {
      const own = report[field];
      if (own && writes(field)) return instant(own.proposed);
      const input = byField.get(field);
      if (input?.kind !== 'time' || input.unreadable) return null;
      return instant(text(input.current));
    };
    const startAt = value(start);
    const endAt = value(end);
    if (startAt === null || endAt === null || endAt >= startAt) continue;
    for (const field of [start, end]) {
      const own = report[field];
      if (!own || !writes(field)) continue;
      report[field] = { ...own, action: 'skipped', reason: 'order' };
    }
  }

  return { report, writes: inputs.map((i) => i.field).filter(writes) };
};
