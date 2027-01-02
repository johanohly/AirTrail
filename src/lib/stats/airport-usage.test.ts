import { describe, expect, it } from 'vitest';

import {
  airportUsage,
  airportVisits,
  flightsOf,
  normalizeGate,
  normalizeRunway,
  normalizeTerminal,
} from './airport-usage';

import type { FlightData } from '#lib/utils/index.ts';

const flight = (from: string, to: string, details: Partial<FlightData> = {}) =>
  ({ from: { iata: from }, to: { iata: to }, ...details }) as FlightData;

const counts = (
  visits: ReturnType<typeof airportVisits>,
  field: Parameters<typeof airportUsage>[1],
) =>
  airportUsage(visits, field).entries.map(({ label, visits }) => [
    label,
    visits.length,
  ]);

describe('normalizing', () => {
  it.each([
    ['9L', '09L'],
    ['09l', '09L'],
    ['RWY 27R', '27R'],
    ['Runway 4', '04'],
    ['16 C', '16C'],
    ['09L/27R', '09L/27R'],
    [' ', null],
    [null, null],
  ])('reads runway %j as %j', (value, expected) => {
    expect(normalizeRunway(value)).toBe(expected);
  });

  it.each([
    ['1', '1'],
    ['T1', '1'],
    ['Terminal 1', '1'],
    ['terminal a', 'A'],
    ['2E', '2E'],
    ['TOM', 'TOM'],
    ['MAIN', 'Main'],
    ['Terminal McNamara', 'McNamara'],
    ['mcnamara', 'Mcnamara'],
    ['', null],
  ])('reads terminal %j as %j', (value, expected) => {
    expect(normalizeTerminal(value)).toBe(expected);
  });

  it.each([
    ['b22', 'B22'],
    ['Gate B 22', 'B22'],
    ['12', '12'],
    ['A7B', 'A7B'],
    [undefined, null],
  ])('reads gate %j as %j', (value, expected) => {
    expect(normalizeGate(value)).toBe(expected);
  });
});

describe('airport usage', () => {
  it('uses departure fields at the origin and arrival fields at the destination', () => {
    const flights = [
      flight('CPH', 'LHR', { departureRunway: '22R', arrivalRunway: '27L' }),
      flight('LHR', 'CPH', { departureRunway: '09R', arrivalRunway: '04L' }),
      flight('LHR', 'JFK', { departureRunway: '27L' }),
    ];
    const visits = airportVisits(flights, 'CPH');

    expect(visits.map((v) => [v.direction, v.runway])).toEqual([
      ['departure', '22R'],
      ['arrival', '04L'],
    ]);
  });

  it('ranks by frequency across spellings, then by name', () => {
    const visits = airportVisits(
      ['27R', '9L', '4L', '09l', 'RWY 09L', '27R', '22R'].map((runway) =>
        flight('CPH', 'LHR', { departureRunway: runway }),
      ),
      'CPH',
    );

    expect(counts(visits, 'runway')).toEqual([
      ['09L', 3],
      ['27R', 2],
      ['04L', 1],
      ['22R', 1],
    ]);
  });

  it('merges terminal names that differ only in case', () => {
    const visits = airportVisits(
      ['McNamara', 'MCNAMARA'].map((departureTerminal) =>
        flight('DTW', 'CID', { departureTerminal }),
      ),
      'DTW',
    );

    expect(counts(visits, 'terminal')).toEqual([['McNamara', 2]]);
  });

  it('counts the airport at the other end, whichever way you flew', () => {
    const visits = airportVisits(
      [flight('CPH', 'LHR'), flight('LHR', 'CPH'), flight('CPH', 'HEL')],
      'CPH',
    );

    expect(counts(visits, 'airport')).toEqual([
      ['LHR', 2],
      ['HEL', 1],
    ]);
  });

  it('keeps missing values out of the ranking', () => {
    const visits = airportVisits(
      [flight('CPH', 'LHR', { departureTerminal: '3' }), flight('CPH', 'LHR')],
      'CPH',
    );
    const usage = airportUsage(visits, 'terminal');

    expect(usage.entries).toHaveLength(1);
    expect(usage.missing).toHaveLength(1);
  });

  it('counts the same gate in two terminals separately', () => {
    const visits = airportVisits(
      ['1', 'T1', '2'].map((terminal) =>
        flight('CPH', 'LHR', {
          departureTerminal: terminal,
          departureGate: '12',
        }),
      ),
      'CPH',
    );

    expect(
      airportUsage(visits, 'gate').entries.map((e) => [
        e.label,
        e.terminal,
        e.visits.length,
      ]),
    ).toEqual([
      ['12', '1', 2],
      ['12', '2', 1],
    ]);
  });

  it.each([
    [['5', null, 'T5'], [['B36', '5', 3]]],
    [
      ['5', null, '3'],
      [
        ['B36', null, 1],
        ['B36', '3', 1],
        ['B36', '5', 1],
      ],
    ],
    [[null, null], [['B36', null, 2]]],
  ])(
    'counts a gate without a terminal at its only known one: %j',
    (terminals, expected) => {
      const visits = airportVisits(
        terminals.map((departureTerminal) =>
          flight('LHR', 'CPH', { departureTerminal, departureGate: 'B36' }),
        ),
        'LHR',
      );

      expect(
        airportUsage(visits, 'gate').entries.map((e) => [
          e.label,
          e.terminal,
          e.visits.length,
        ]),
      ).toEqual(expected);
    },
  );

  it('counts a round trip to the same airport twice but lists it once', () => {
    const visits = airportVisits([flight('CPH', 'CPH')], 'CPH');

    expect(visits).toHaveLength(2);
    expect(flightsOf(visits)).toHaveLength(1);
  });
});
