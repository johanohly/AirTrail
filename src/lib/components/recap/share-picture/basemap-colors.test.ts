import type { FillLayerSpecification } from 'maplibre-gl';
import { expect, it } from 'vitest';

import { hasWater, pictureStyle } from './basemap-colors';

const water: FillLayerSpecification = {
  id: 'ocean',
  type: 'fill',
  source: 'tiles',
  'source-layer': 'water',
};

it('recognises vector water under raster relief', () => {
  expect(
    hasWater([water, { id: 'relief', type: 'raster', source: 'hillshade' }]),
  ).toBe(true);
});

it('keeps the original colours when the background represents water', () => {
  expect(
    hasWater([
      { id: 'water', type: 'background' },
      { ...water, 'source-layer': 'countries' },
      { ...water, layout: { visibility: 'none' } },
      { ...water, paint: { 'fill-opacity': 0 } },
    ]),
  ).toBe(false);
});

it('keeps credits for hidden relief and skips street and airport detail', () => {
  const style = pictureStyle({
    version: 8,
    sources: {
      relief: { type: 'raster', attribution: 'Relief' },
      'airport-overlay': { type: 'vector' },
    },
    layers: [
      water,
      { id: 'hillshade', source: 'relief', type: 'raster' },
      { ...water, id: 'terminal', source: 'airport-overlay' },
      { ...water, id: 'pond', minzoom: 8 },
      { ...water, id: 'park', 'source-layer': 'park' },
    ],
  });
  expect(style.layers).toEqual([water]);
  expect(style.sources).toEqual({
    relief: { type: 'raster', attribution: 'Relief' },
  });
});
