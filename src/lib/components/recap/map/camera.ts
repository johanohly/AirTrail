import type { Map as MapLibreMap } from 'maplibre-gl';

import { fitShapeBounds, type FitShape } from '#lib/map/fit-geometry.ts';
import type { FlightPaths } from '#lib/map/flight-path.ts';
import { globeCameraForShape } from '#lib/map/globe-fit.ts';
import type { MapPreferences } from '#lib/map/map-preferences.svelte.ts';
import type { YearMapData } from '#lib/recap/map-data.ts';

export type Padding = {
  top: number;
  right: number;
  bottom: number;
  left: number;
};
export type Viewport = {
  map: MapLibreMap | undefined;
  loaded: boolean;
  projection: MapPreferences['projection'];
  width: number;
  height: number;
  padding: Padding;
  covered: Padding;
};

// Two short flights would otherwise fill the map with one strait.
export const MAX_ZOOM = 5.4;

export const cameraTarget = (
  map: MapLibreMap,
  { projection, width, height, padding }: Viewport,
  geometry: YearMapData,
  routes: FlightPaths,
  frame: number[],
) => {
  const shape: FitShape = { arcs: [], tracks: [] };
  for (const index of frame) {
    const entry = routes[index];
    if (!entry?.route) {
      const part = geometry.routes[index];
      const point = part?.from ?? part?.to;
      if (point) shape.arcs.push({ from: point, to: point });
    } else if (entry.track)
      shape.tracks.push({ route: entry.route, path: entry.track });
    else shape.arcs.push(entry.route);
  }
  if (projection === 'globe')
    return globeCameraForShape(shape, { width, height, padding }, MAX_ZOOM);
  const bounds = fitShapeBounds(shape);
  return bounds && map.cameraForBounds(bounds, { padding, maxZoom: MAX_ZOOM });
};
