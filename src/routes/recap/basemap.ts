import { convertFilter } from '@maplibre/maplibre-gl-style-spec';
import type {
  ExpressionSpecification,
  FilterSpecification,
  Map as MapLibreMap,
} from 'maplibre-gl';
import { type BasemapMode, repaint, type MapPaint } from './paint';

// The recap labels take over from the basemap's own city names.
export const hideCities = (m: MapLibreMap, names: string[]) => {
  const originals = new Map<string, FilterSpecification | null>();
  const ours = new Map<string, string>();
  const apply = () => {
    for (const layer of m.getStyle()?.layers ?? []) {
      if (
        layer.type !== 'symbol' ||
        (layer['source-layer'] !== 'place' &&
          layer['source-layer'] !== 'places')
      )
        continue;
      const { id } = layer;
      const own = m.getFilter(id) ?? null;
      // A new style brings its own filters, so only ours are left alone.
      if (ours.get(id) === JSON.stringify(own)) continue;
      originals.set(id, own);
      const other: ExpressionSpecification = [
        'any',
        ['==', ['coalesce', ['get', 'class'], ['get', 'kind']], 'country'],
        [
          '!',
          [
            'in',
            [
              'coalesce',
              ['get', 'name_en'],
              ['get', 'name:en'],
              ['get', 'name'],
            ],
            ['literal', names],
          ],
        ],
      ];
      // Protomaps uses legacy filters. MapLibre rejects a mix of syntaxes.
      const next: FilterSpecification =
        own == null ? other : ['all', convertFilter(own), other];
      ours.set(id, JSON.stringify(next));
      m.setFilter(id, next);
    }
  };
  apply();
  m.on('styledata', apply);
  return () => {
    m.off('styledata', apply);
    for (const [id, filter] of originals)
      if (m.getLayer(id)) m.setFilter(id, filter);
  };
};

export const paintBasemap = (
  m: MapLibreMap,
  colors: MapPaint,
  mode: BasemapMode,
) => {
  const apply = () => {
    const layers = m.getStyle()?.layers ?? [];
    for (const layer of layers) repaint(m, layer, colors, mode);
  };
  apply();
  m.on('styledata', apply);
  return () => {
    m.off('styledata', apply);
  };
};
