import type { LayerSpecification, Map as MapLibreMap } from 'maplibre-gl';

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
  const hide = () => {
    if (map.getLayoutProperty(id, 'visibility') !== 'none')
      map.setLayoutProperty(id, 'visibility', 'none');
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
  if (layer.type === 'raster') return hide();
  // Layers of our own have no source layer. The airport plans have settings
  // of their own, and only show far closer in than an image ever is.
  if (!source || id.startsWith('airport-overlay')) return;
  if (layer.type === 'fill' && source === 'water')
    return set('fill-color', paint.water);
  if (
    layer.type === 'line' &&
    (source === 'boundary' || source === 'boundaries')
  ) {
    if (id === 'boundary_3' || id === 'boundary_state') return hide();
    return set('line-color', paint.border);
  }
  if (
    layer.type === 'symbol' &&
    (source === 'water_name' ||
      ((source === 'place' || source === 'places') &&
        /country|city|locality/.test(id)))
  ) {
    set('text-color', paint.text);
    set('text-halo-width', 0);
    set('icon-opacity', 0);
    return;
  }
  hide();
};
