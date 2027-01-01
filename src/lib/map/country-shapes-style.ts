import type { SourceSpecification, StyleSpecification } from 'maplibre-gl';

import { normalizeMapTheme } from '#lib/map/basemap.ts';

const COLORS = {
  light: { sea: '#d4d4d8', land: '#fafafa', border: '#d4d4d8' },
  dark: { sea: '#18181b', land: '#0d0d0f', border: '#3f3f46' },
};

/*
 * A plain map from the country shapes that AirTrail has itself, for a server or
 * a browser without access to the internet.
 */
export const countryShapesStyle = (theme?: string): StyleSpecification => {
  const { sea, land, border } = COLORS[normalizeMapTheme(theme)];
  return {
    version: 8,
    sources: {
      countries: {
        type: 'vector',
        url: 'pmtiles:///countries.pmtiles',
        attribution: '© EuroGeographics for the administrative boundaries',
      },
    },
    layers: [
      { id: 'sea', type: 'background', paint: { 'background-color': sea } },
      {
        id: 'countries',
        type: 'fill',
        source: 'countries',
        'source-layer': 'countries',
        paint: { 'fill-color': land, 'fill-outline-color': border },
      },
    ],
  };
};

/** Files that AirTrail hosts itself, and shapes that are drawn on the map. */
const isOwnSource = (source: SourceSpecification) =>
  source.type === 'geojson' ||
  ('url' in source && source.url?.startsWith('pmtiles:///') === true);

/**
 * Whether a style has no map from elsewhere. The server sends one like that
 * when it can't reach the map's provider.
 */
export const isWithoutBasemap = ({ sources }: StyleSpecification) =>
  Object.values(sources).every(isOwnSource);

/** Whether `sourceId` comes from the internet. */
export const isOutsideSource = (
  { sources }: StyleSpecification,
  sourceId: string,
) => {
  const source = sources[sourceId];
  return source !== undefined && !isOwnSource(source);
};
