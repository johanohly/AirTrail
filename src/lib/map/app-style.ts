import {
  AIRPORT_STYLE_ROUTE_PATH,
  getAirportGatePillImageId,
} from '#lib/map/airport-style.ts';
import { normalizeMapTheme } from '#lib/map/basemap.ts';
import {
  getOpenAipPatternImages,
  getOpenAipSymbolImages,
} from '#lib/map/openaip.ts';
import type { CustomImageSpec } from 'svelte-maplibre';

import { asset } from '$app/paths';
import type { MapBasemap } from './basemap';

type AppMapConfig = {
  lightStyleUrl?: string | null;
  darkStyleUrl?: string | null;
  styleRevision?: number;
};

export const getDefaultAppMapStyleUrl = (
  theme?: string,
  basemap: MapBasemap = 'default',
  configRevision = 0,
) => {
  const normalizedTheme = normalizeMapTheme(theme);
  const params = new URLSearchParams({ theme: normalizedTheme });
  if (configRevision > 0) {
    params.set('v', String(configRevision));
  }
  if (basemap === 'satellite') {
    params.set('basemap', 'satellite');
  }

  return `${AIRPORT_STYLE_ROUTE_PATH}?${params}`;
};

export const getConfiguredAppMapStyleUrl = (
  theme?: string,
  config?: AppMapConfig | null,
  basemap: MapBasemap = 'default',
) => {
  const normalizedTheme = normalizeMapTheme(theme);
  const configRevision = config?.styleRevision ?? 0;
  if (basemap === 'satellite') {
    return getDefaultAppMapStyleUrl(normalizedTheme, basemap, configRevision);
  }

  if (normalizedTheme === 'dark') {
    return (
      config?.darkStyleUrl ||
      getDefaultAppMapStyleUrl(normalizedTheme, basemap, configRevision)
    );
  }

  return (
    config?.lightStyleUrl ||
    getDefaultAppMapStyleUrl(normalizedTheme, basemap, configRevision)
  );
};

export const isManagedAppMapStyleUrl = (styleUrl: string) =>
  styleUrl.startsWith(`${AIRPORT_STYLE_ROUTE_PATH}?`);

export const getAppMapImages = (
  theme: string | undefined = 'light',
): CustomImageSpec[] => {
  const normalizedTheme = normalizeMapTheme(theme);

  return [
    {
      id: getAirportGatePillImageId('light'),
      url: asset('airport-style/gate-pill-light@2x.png'),
      options: {
        pixelRatio: 2,
      },
    },
    {
      id: getAirportGatePillImageId('dark'),
      url: asset('airport-style/gate-pill-dark@2x.png'),
      options: {
        pixelRatio: 2,
      },
    },
    ...(['white', 'blue', 'gray', 'green', 'red', 'yellow'] as const).map(
      (color) => ({
        id: `chevron-${color}`,
        url: asset(`airport-style/chevron-${color}@2x.png`),
        options: { pixelRatio: 2 },
      }),
    ),
    {
      id: 'papi',
      url: asset('airport-style/papi@2x.png'),
      options: { pixelRatio: 2 },
    },
    {
      id: 'windsock',
      url: asset('airport-style/windsock@2x.png'),
      options: { pixelRatio: 2 },
    },
    {
      id: 'tower',
      url: asset('airport-style/tower@2x.png'),
      options: { pixelRatio: 2 },
    },
    ...getOpenAipPatternImages(),
    ...getOpenAipSymbolImages(normalizedTheme),
  ];
};
