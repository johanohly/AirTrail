import { describe, expect, it } from 'vitest';

import { createEmptyImportUnknowns } from '../model';

import {
  countStates,
  flightStatuses,
  type FlightProgress,
} from './flight-states';

import type { CreateFlight } from '#lib/db/types.ts';

const known = { from: { id: 1 }, to: { id: 2 } };
const nothing: FlightProgress = {
  checks: new Map(),
  saved: new Map(),
  failures: new Map(),
};
const statuses = (
  flights: object[],
  airports: Record<string, number[]> = {},
  progress: Partial<FlightProgress> = {},
) =>
  flightStatuses(
    {
      flights: flights as CreateFlight[],
      unknowns: { ...createEmptyImportUnknowns(), airports },
    },
    { ...nothing, ...progress },
  );
const states = (...args: Parameters<typeof statuses>) =>
  statuses(...args).map(({ state }) => state);

describe('flightStatuses', () => {
  it('follows a flight from the file to AirTrail', () => {
    expect(states([known])).toEqual(['unchecked']);
    const checks = new Map([[0, { outcome: 'new' as const }]]);
    expect(states([known], {}, { checks })).toEqual(['new']);
    const saved = new Map([[0, 'new' as const]]);
    expect(states([known], {}, { checks, saved })).toEqual(['added']);
  });

  it('blocks a flight while one of its airports is unknown', () => {
    const halfKnown = { from: { id: 1 }, to: null };
    expect(states([halfKnown, known], { THF: [0] })).toEqual([
      'blocked',
      'unchecked',
    ]);
  });

  it('blocks a flight whose stop is unknown, although it has both airports', () => {
    expect(states([known], { THF: [0] })).toEqual(['blocked']);
  });

  it('refuses a flight without the name of an airport, as nobody can find it', () => {
    const refused = { state: 'refused', problem: expect.any(String) };
    expect(statuses([{ from: null, to: { id: 2 } }], { '': [0] })).toEqual([
      refused,
    ]);
    expect(statuses([{ from: null, to: { id: 2 } }])).toEqual([refused]);
  });

  it('says why the server refused a flight, before or while saving', () => {
    const problem = 'Arrival must be after departure';
    const checks = new Map([[0, { outcome: 'refused' as const, problem }]]);
    expect(statuses([known], {}, { checks })).toEqual([
      { state: 'refused', problem },
    ]);
    const failures = new Map([[0, problem]]);
    expect(statuses([known], {}, { failures })).toEqual([
      { state: 'refused', problem },
    ]);
  });
});

it('counts every flight exactly once', () => {
  const flights = Array.from({ length: 9 }, () => known);
  const counts = countStates(
    statuses(
      [...flights, { from: null, to: null }],
      { THF: [0] },
      {
        checks: new Map([
          [1, { outcome: 'new' }],
          [2, { outcome: 'completed' }],
          [3, { outcome: 'repeated' }],
        ]),
        saved: new Map([
          [4, 'new'],
          [5, 'completed'],
          [6, 'known'],
        ]),
        failures: new Map([[7, 'No']]),
      },
    ),
  );
  expect(counts).toEqual({
    unchecked: 1,
    blocked: 1,
    refused: 2,
    new: 1,
    completed: 1,
    known: 1,
    repeated: 1,
    added: 1,
    updated: 1,
  });
});
