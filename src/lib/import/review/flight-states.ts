import type { ProcessResult } from '../model';

import type { FlightCheck } from './check-flights';

import type { ImportOutcome } from '#lib/server/flight/plan-import.ts';

/*
 * Where a flight of a file stands. Every flight is in exactly one of these, so
 * their counts always add up to the whole file.
 */
export type FlightState =
  /** Not compared with the flights in AirTrail yet. */
  | 'unchecked'
  /** Waits for an airport that AirTrail doesn't know. */
  | 'blocked'
  /** Can't be imported, for a reason. */
  | 'refused'
  /** What the import is going to do with it. */
  | ImportOutcome
  /** What the import did with it, where that changed something. */
  | 'added'
  | 'updated';

export type FlightStatus = { state: FlightState; problem?: string };

const SAVED_STATES: Record<ImportOutcome, FlightState> = {
  new: 'added',
  completed: 'updated',
  known: 'known',
  repeated: 'repeated',
};

/** What is known about the flights by their place in the file. */
export type FlightProgress = {
  checks: ReadonlyMap<number, FlightCheck>;
  saved: ReadonlyMap<number, ImportOutcome>;
  /** Why saving a flight failed. */
  failures: ReadonlyMap<number, string>;
};

export const flightStatuses = (
  { flights, unknowns }: Pick<ProcessResult, 'flights' | 'unknowns'>,
  { checks, saved, failures }: FlightProgress,
): FlightStatus[] => {
  const unknown = new Set(Object.values(unknowns.airports).flat());
  const unnamed = new Set(unknowns.airports['']);
  return flights.map(({ from, to }, index): FlightStatus => {
    const outcome = saved.get(index);
    if (outcome) return { state: SAVED_STATES[outcome] };
    // Nobody can look up an airport the file doesn't name.
    if (unnamed.has(index) || ((!from || !to) && !unknown.has(index)))
      return {
        state: 'refused',
        problem: "The file doesn't say both airports",
      };
    if (unknown.has(index)) return { state: 'blocked' };
    const failure = failures.get(index);
    if (failure) return { state: 'refused', problem: failure };
    const check = checks.get(index);
    return check
      ? { state: check.outcome, problem: check.problem }
      : { state: 'unchecked' };
  });
};

export const countStates = (statuses: readonly FlightStatus[]) => {
  const counts: Record<FlightState, number> = {
    unchecked: 0,
    blocked: 0,
    refused: 0,
    new: 0,
    completed: 0,
    known: 0,
    repeated: 0,
    added: 0,
    updated: 0,
  };
  for (const { state } of statuses) counts[state]++;
  return counts;
};
export type StateCounts = ReturnType<typeof countStates>;
