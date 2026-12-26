import { describe, expect, it } from 'vitest';

import bounds from '../../../static/countries-bounds.json';
import { countryFit, type CountryBox } from './country-fit';

const box = (code: keyof typeof bounds) => bounds[code] as CountryBox;
const boxes = (...codes: (keyof typeof bounds)[]) => codes.map(box);

describe('countryFit', () => {
  it('fits a single country', () => {
    const fit = countryFit(boxes('DK'));
    expect(fit).toEqual({
      bounds: [
        [bounds.DK[0], bounds.DK[1]],
        [bounds.DK[2], bounds.DK[3]],
      ],
    });
  });

  it('fits the US across the antimeridian instead of around the world', () => {
    const fit = countryFit(boxes('US'));
    expect(fit).toHaveProperty('bounds');
    const [[west], [east]] = (fit as { bounds: number[][] }).bounds as [
      [number],
      [number],
    ];
    // From the western Aleutians east to Maine.
    expect(west).toBeGreaterThan(170);
    expect(east).toBeCloseTo(-66.96, 1);
  });

  it('fits Fiji and New Zealand together across the antimeridian', () => {
    const fit = countryFit(boxes('FJ', 'NZ')) as {
      bounds: [[number, number], [number, number]];
    };
    expect(fit.bounds[0][0]).toBeCloseTo(box('NZ')[0], 5);
    expect(fit.bounds[1][0]).toBeCloseTo(box('NZ')[2], 5);
  });

  it('centers on Europe for countries all round the northern hemisphere', () => {
    const fit = countryFit(
      boxes('DK', 'GB', 'ES', 'IT', 'US', 'CA', 'JP', 'TH', 'AE'),
    ) as { center: [number, number] };
    expect(fit).toHaveProperty('center');
    // Most of them are in Europe, so the view faces it.
    expect(fit.center[0]).toBeGreaterThan(0);
    expect(fit.center[0]).toBeLessThan(40);
  });

  it('merges a wrapped country with its neighbours on the other side', () => {
    const fit = countryFit(boxes('US', 'CA', 'MX')) as {
      bounds: [[number, number], [number, number]];
    };
    expect(fit.bounds[0][0]).toBeGreaterThan(170);
    expect(fit.bounds[1][0]).toBeCloseTo(box('CA')[2], 5);
  });

  it('ignores Antarctica when placing the view', () => {
    expect(countryFit(boxes('AQ'))).toBeNull();
    expect(countryFit(boxes('AQ', 'DK'))).toEqual(countryFit(boxes('DK')));
  });
});
