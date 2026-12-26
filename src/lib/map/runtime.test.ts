import type * as maplibregl from 'maplibre-gl';
import { describe, expect, it } from 'vitest';

import { bindLayersBelowLabels } from './runtime';

const fakeMap = (layers: { id: string; type: string }[]) => {
  const listeners = new Set<() => void>();
  const map = {
    getStyle: () => ({ layers: [...layers] }),
    moveLayer: (id: string, before: string) => {
      const [layer] = layers.splice(
        layers.findIndex((l) => l.id === id),
        1,
      );
      layers.splice(
        layers.findIndex((l) => l.id === before),
        0,
        layer!,
      );
    },
    on: (_type: string, listener: () => void) => listeners.add(listener),
    off: (_type: string, listener: () => void) => listeners.delete(listener),
  } as unknown as maplibregl.Map;
  return {
    map,
    loadStyle: () => listeners.forEach((listener) => listener()),
    order: () => layers.map(({ id }) => id),
  };
};

describe('bindLayersBelowLabels', () => {
  it('moves areas that a new style put on top back below the labels', () => {
    const { map, loadStyle, order } = fakeMap([
      { id: 'water', type: 'fill' },
      { id: 'place-names', type: 'symbol' },
      { id: 'routes', type: 'line' },
      { id: 'night', type: 'fill' },
      { id: 'twilight', type: 'fill' },
    ]);
    const unbind = bindLayersBelowLabels(map, (id) => /night|light/.test(id));

    loadStyle();
    expect(order()).toEqual([
      'water',
      'night',
      'twilight',
      'place-names',
      'routes',
    ]);

    unbind();
    map.moveLayer('night', 'routes');
    loadStyle();
    expect(order().indexOf('night')).toBeGreaterThan(2);
  });

  it('keeps areas that are already below the labels where they are', () => {
    // The satellite style has no labels, so the first ones are openAIP's.
    const { map, loadStyle, order } = fakeMap([
      { id: 'satellite', type: 'raster' },
      { id: 'night', type: 'fill' },
      { id: 'airspaces', type: 'fill' },
      { id: 'airspace-names', type: 'symbol' },
    ]);
    bindLayersBelowLabels(map, (id) => id === 'night');
    loadStyle();
    expect(order()).toEqual([
      'satellite',
      'night',
      'airspaces',
      'airspace-names',
    ]);
  });

  it('leaves a style without labels alone', () => {
    const { map, loadStyle, order } = fakeMap([
      { id: 'countries', type: 'fill' },
      { id: 'photo', type: 'raster' },
    ]);
    bindLayersBelowLabels(map, (id) => id === 'countries');
    loadStyle();
    expect(order()).toEqual(['countries', 'photo']);
  });
});
