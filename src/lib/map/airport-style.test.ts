import {
  featureFilter,
  type FilterSpecification,
} from '@maplibre/maplibre-gl-style-spec';
import { describe, expect, test } from 'vitest';

import {
  buildAirportStyle,
  type AirportStyleProvider,
  type AirportStyleTheme,
} from './airport-style';
import { MAP_PROVIDERS, MAP_THEMES } from './basemap';

const fonts = {
  regular: ['Noto Sans Regular'],
  emphasis: ['Noto Sans Bold'],
};

const buildStyle = ({
  attribution,
  creditsOpenStreetMap = false,
  layers = [],
  provider = 'local',
  theme = 'light',
}: {
  attribution?: string;
  creditsOpenStreetMap?: boolean;
  layers?: Array<Record<string, unknown>>;
  provider?: AirportStyleProvider;
  theme?: AirportStyleTheme;
} = {}) =>
  buildAirportStyle(
    {
      version: 8,
      sources: {
        basemap: {
          type: 'vector',
          ...(attribution ? { attribution } : {}),
        },
      },
      layers,
    },
    { fonts, creditsOpenStreetMap, provider, theme },
  );

test.each(
  MAP_THEMES.flatMap((theme) =>
    [...MAP_PROVIDERS, 'local' as const].map((provider) => ({
      theme,
      provider,
    })),
  ),
)(
  'uses only retained airport tile data: $provider/$theme',
  ({ provider, theme }) => {
    const overlay =
      buildStyle({ provider, theme }).layers?.filter(
        (layer) => layer.source === 'airport-overlay',
      ) ?? [];
    expect(overlay.length).toBeGreaterThan(0);

    const removedProperties = ['osm_id', 'surface', 'length_m'];
    const checkPropertyReads = (value: unknown) => {
      if (Array.isArray(value)) {
        if (value[0] === 'get' || value[0] === 'has') {
          // Dynamic property names need a new audit of the tile trimming contract.
          expect(typeof value[1]).toBe('string');
          expect(removedProperties).not.toContain(value[1]);
        }
        if (
          ['==', '!=', '<', '<=', '>', '>=', 'in', '!in', '!has'].includes(
            value[0],
          ) &&
          typeof value[1] === 'string'
        ) {
          // Legacy filters put the property name directly after the operator.
          expect(removedProperties).not.toContain(value[1]);
        }
        value.forEach(checkPropertyReads);
      } else if (value && typeof value === 'object') {
        // Legacy data-driven style functions also read a named property.
        expect(removedProperties).not.toContain(
          (value as Record<string, unknown>).property,
        );
        Object.values(value).forEach(checkPropertyReads);
      } else if (typeof value === 'string') {
        // Token strings such as "{ref}" are property reads too.
        for (const property of removedProperties) {
          expect(value).not.toContain(`{${property}}`);
        }
      }
    };

    for (const layer of overlay) {
      expect(layer['source-layer']).not.toBe('aerodrome');
      checkPropertyReads(layer);
    }

    const labelLayers = overlay.filter(
      (layer) => layer['source-layer'] === 'airport_labels',
    );
    expect(labelLayers.length).toBeGreaterThan(0);
    const acceptedTypes = new Set<string>();
    for (const layer of labelLayers) {
      const compiled = featureFilter(
        layer.filter as FilterSpecification,
        `${layer.id}.filter`,
      );
      // Include the discarded runway/taxiway labels and unexpected/missing types.
      for (const type of [
        'gate',
        'terminal',
        'runway',
        'taxiway',
        'aerodrome',
        'apron',
        'other',
        undefined,
      ]) {
        for (const geometry of ['Point', 'LineString', 'Polygon'] as const) {
          for (const zoom of [0, 9, 13, 15, 24]) {
            const matches = compiled.filter(
              { zoom },
              {
                type: geometry,
                properties: {
                  ...(type ? { type, aeroway: type } : {}),
                  name: 'A1',
                  'name:en': 'A1',
                  ref: '09',
                },
              },
            );
            if (matches) {
              expect(['gate', 'terminal']).toContain(type);
              acceptedTypes.add(type!);
            }
          }
        }
      }
    }
    expect(acceptedTypes).toEqual(new Set(['gate', 'terminal']));
  },
);

describe('airport style attribution', () => {
  test('does not repeat OpenStreetMap attribution from the basemap', () => {
    const style = buildStyle({
      attribution: '&copy; CARTO, &copy; OpenStreetMap contributors',
    });

    expect(style.sources?.['airport-overlay']?.attribution).toBe('');
  });

  test('does not repeat attribution supplied by delayed TileJSON', () => {
    const style = buildStyle({ creditsOpenStreetMap: true });

    expect(style.sources?.['airport-overlay']?.attribution).toBe('');
  });

  test('credits OpenStreetMap when the basemap does not', () => {
    const style = buildStyle();

    expect(style.sources?.['airport-overlay']).toMatchObject({
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    });
  });
});

describe('airport overlay placement', () => {
  test('draws above basemap runways and roads that follow an early symbol layer', () => {
    const style = buildStyle({
      provider: 'openfreemap',
      layers: [
        { id: 'water_name', type: 'symbol', 'source-layer': 'water_name' },
        { id: 'aeroway-runway', type: 'line', 'source-layer': 'aeroway' },
        { id: 'highway_minor', type: 'line', 'source-layer': 'transportation' },
        { id: 'road_oneway', type: 'symbol', 'source-layer': 'transportation' },
        { id: 'railway', type: 'line', 'source-layer': 'transportation' },
        {
          id: 'highway_name_other',
          type: 'symbol',
          'source-layer': 'transportation_name',
        },
      ],
    });
    const ids = style.layers?.map((layer) => layer.id) ?? [];
    const apronIndex = ids.indexOf('airport-overlay-apron');

    expect(apronIndex).toBeGreaterThan(ids.indexOf('railway'));
    expect(apronIndex).toBeLessThan(ids.indexOf('highway_name_other'));
  });
});

describe('airport overlay provider adaptations', () => {
  test('removes OpenFreeMap airport labels without hiding other layers', () => {
    const style = buildStyle({
      provider: 'openfreemap',
      layers: [
        {
          id: 'aeroway-runway',
          type: 'line',
          'source-layer': 'aeroway',
        },
        {
          id: 'airport',
          type: 'symbol',
          'source-layer': 'aerodrome_label',
        },
        {
          id: 'place-city',
          type: 'symbol',
          'source-layer': 'place',
        },
      ],
    });

    expect(style.layers?.map((layer) => layer.id)).not.toContain('airport');
    expect(style.layers?.map((layer) => layer.id)).toEqual(
      expect.arrayContaining(['aeroway-runway', 'place-city']),
    );
  });

  test('excludes only aerodromes from the Protomaps POI layer', () => {
    const originalFilter = ['>=', ['zoom'], ['get', 'min_zoom']];
    const style = buildStyle({
      provider: 'protomaps',
      layers: [
        {
          id: 'pois',
          type: 'symbol',
          'source-layer': 'pois',
          filter: originalFilter,
        },
      ],
    });

    expect(style.layers?.find((layer) => layer.id === 'pois')?.filter).toEqual([
      'all',
      originalFilter,
      ['!=', ['get', 'kind'], 'aerodrome'],
    ]);
  });
});
