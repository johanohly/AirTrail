import { expect, it } from 'vitest';

import type { AirportUsageEntry } from './airport-usage';
import { compassRunways } from './runway-compass';

const entry = (label: string) =>
  ({ key: label, label, visits: [{}] }) as unknown as AirportUsageEntry;

it('points runways at their heading, with parallels side by side', () => {
  expect(
    compassRunways(['27R', '09L', '16C', '36'].map(entry)).map((runway) => [
      runway.heading,
      runway.side,
    ]),
  ).toEqual([
    [270, 1],
    [90, -1],
    [160, 0],
    [360, 0],
  ]);
});

it('leaves out names that have no heading', () => {
  expect(compassRunways(['09L/27R', '37', '00', 'N'].map(entry))).toEqual([]);
});
