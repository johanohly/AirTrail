import type { FillLayerSpecification } from 'maplibre-gl';
import { expect, it } from 'vitest';

import { hasWater } from './paint';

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
