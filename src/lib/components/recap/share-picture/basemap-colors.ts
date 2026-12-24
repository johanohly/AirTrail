import type {
  LayerSpecification,
  Map as MapLibreMap,
  StyleSpecification,
} from 'maplibre-gl';

import { MAX_ZOOM } from '#lib/components/recap/map/camera.ts';

export type BasemapMode = 'satellite' | 'vector' | 'original';

export type MapPaint = {
  brightness: [number, number];
  tint: number;
  land: string;
  water: string;
  border: string;
  text: string;
  route: string;
};

export const hasWater = (layers: LayerSpecification[]) =>
  layers.some(
    (layer) =>
      layer.type === 'fill' &&
      layer['source-layer'] === 'water' &&
      layer.layout?.visibility !== 'none' &&
      layer.paint?.['fill-opacity'] !== 0,
  );

/*
 * Two tones for the real basemap: land and water, with borders and the names
 * of countries, cities and seas. Roads, parks and buildings would only be
 * noise at the size a share image is seen.
 */
const keepLayer = (layer: LayerSpecification) => {
  if (layer.type === 'raster') return false;
  const source = 'source-layer' in layer ? layer['source-layer'] : undefined;
  if (!source) return true;
  if (layer.type === 'fill') return source === 'water';
  if (layer.type === 'line')
    return (
      (source === 'boundary' || source === 'boundaries') &&
      layer.id !== 'boundary_3' &&
      layer.id !== 'boundary_state'
    );
  return (
    layer.type === 'symbol' &&
    (source === 'water_name' ||
      ((source === 'place' || source === 'places') &&
        /country|city|locality/.test(layer.id)))
  );
};

export const pictureStyle = (style: StyleSpecification) => {
  const layers = style.layers.filter(
    (layer) =>
      (layer.minzoom ?? 0) <= MAX_ZOOM &&
      !('source' in layer && layer.source === 'airport-overlay'),
  );
  delete style.sources['airport-overlay'];
  style.layers = hasWater(layers) ? layers.filter(keepLayer) : layers;
  return style;
};

export const repaint = (
  map: MapLibreMap,
  layer: LayerSpecification,
  paint: MapPaint,
  mode: BasemapMode,
) => {
  const { id } = layer;
  const source = 'source-layer' in layer ? layer['source-layer'] : undefined;
  const set = (
    name: Parameters<MapLibreMap['setPaintProperty']>[1],
    value: string | number,
  ) => {
    if (map.getPaintProperty(id, name) !== value)
      map.setPaintProperty(id, name, value);
  };
  if (mode === 'satellite') {
    if (layer.type !== 'raster') return;
    set('raster-saturation', paint.tint ? -1 : 0);
    set('raster-brightness-min', paint.brightness[0]);
    set('raster-brightness-max', paint.brightness[1]);
    return;
  }
  if (mode === 'original') {
    if (layer.type === 'symbol' && layer.layout?.['text-field'])
      set('text-opacity', 0);
    return;
  }
  if (layer.type === 'background') return set('background-color', paint.land);
  if (!source) return;
  if (layer.type === 'fill') set('fill-color', paint.water);
  if (layer.type === 'line') set('line-color', paint.border);
  if (layer.type === 'symbol') {
    set('text-color', paint.text);
    set('text-halo-width', 0);
    set('icon-opacity', 0);
  }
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
