import { describe, expect, it } from 'vitest';

import { airportContinent } from './continent';

describe('airportContinent', () => {
  it.each([
    { name: 'the Canary Islands', from: 'AF', at: 'ES-CN', expected: 'EU' },
    { name: 'Ceuta', from: 'AF', at: 'ES-CE', expected: 'EU' },
    { name: 'Melilla', from: 'AF', at: 'ES-ML', expected: 'EU' },
    { name: 'a Greek island', from: 'AS', at: 'GR-L', expected: 'EU' },
    { name: 'Cyprus', from: 'AS', at: 'CY-04', expected: 'EU' },
    { name: 'Tatarstan', from: 'AS', at: 'RU-TA', expected: 'EU' },
    { name: 'Novosibirsk', from: 'EU', at: 'RU-NVS', expected: 'AS' },
    { name: 'European Istanbul', from: 'EU', at: 'TR-34', expected: 'EU' },
    { name: 'Asian Istanbul', from: 'AS', at: 'TR-34', expected: 'AS' },
    { name: 'an Antarctic airport', from: 'AN', at: 'TF-U-A', expected: 'AN' },
    {
      name: 'Taiwan, which has no continent',
      from: 'AS',
      at: 'TW-TPE',
      expected: 'AS',
    },
  ] as const)('places $name in $expected', ({ from, at, expected }) => {
    expect(
      airportContinent({
        continent: from,
        iso_country: at.slice(0, 2),
        iso_region: at,
      }),
    ).toBe(expected);
  });
});
