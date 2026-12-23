import type { LayerSpecification, Map as MapLibreMap } from 'maplibre-gl';

export type MapPaint = {
  land: string;
  water: string;
  border: string;
  text: string;
  route: string;
};

/*
 * Two tones for the real basemap: land and water, with borders and the names
 * of countries, cities and seas. Roads, parks and buildings would only be
 * noise at the size a share image is seen.
 */
export const repaint = (
  map: MapLibreMap,
  layer: LayerSpecification,
  paint: MapPaint,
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
  if (layer.type === 'background') return set('background-color', paint.land);
  if (layer.type === 'raster') {
    // Preserve the imagery with contrast for the route and heading.
    const light = paint.land === '#ffffff';
    set('raster-brightness-min', light ? 0.62 : 0);
    set('raster-brightness-max', light ? 1 : 0.48);
    return;
  }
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
