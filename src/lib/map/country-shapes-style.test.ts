import type { StyleSpecification } from 'maplibre-gl';
import { expect, it } from 'vitest';

import {
  countryShapesStyle,
  isOutsideSource,
  isWithoutBasemap,
} from './country-shapes-style';

const overlay = {
  type: 'vector',
  url: 'pmtiles:///airport-overlay.pmtiles',
} as const;
const style = (sources: StyleSpecification['sources']): StyleSpecification => ({
  version: 8,
  sources,
  layers: [],
});

it('needs nothing from the internet itself', () => {
  expect(isWithoutBasemap(countryShapesStyle('dark'))).toBe(true);
  expect(countryShapesStyle('light').layers).not.toEqual(
    countryShapesStyle('dark').layers,
  );
});

it('knows a style without a map, whatever AirTrail adds to it', () => {
  expect(isWithoutBasemap(style({}))).toBe(true);
  expect(isWithoutBasemap(style({ overlay }))).toBe(true);
});

it.each([
  ['tiles', { type: 'raster', tiles: ['https://example.com/{z}.png'] }],
  ['an archive', { type: 'vector', url: 'pmtiles://https://example.com/a' }],
] as const)('tells %s from elsewhere from its own files', (_, source) => {
  const mixed = style({ map: { ...source } as never, overlay });
  expect(isWithoutBasemap(mixed)).toBe(false);
  expect(isOutsideSource(mixed, 'map')).toBe(true);
  expect(isOutsideSource(mixed, 'overlay')).toBe(false);
  expect(isOutsideSource(mixed, 'gone')).toBe(false);
});
