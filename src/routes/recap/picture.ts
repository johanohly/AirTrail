import { goto } from '$app/navigation';
import type { MapPreferences } from '#lib/map/map-preferences.svelte.ts';

export type PictureMap = Pick<MapPreferences, 'projection' | 'basemap'>;

export const pictureDefaults = ({ projection, basemap }: PictureMap) => ({
  projection,
  basemap,
});

export const whenIdle = (draw: () => void) => {
  if ('requestIdleCallback' in globalThis) {
    const id = requestIdleCallback(draw);
    return () => cancelIdleCallback(id);
  }
  const id = setTimeout(draw, 100);
  return () => clearTimeout(id);
};

// A regular navigation refetches the flights, which fails offline.
export const openOffline = (event: MouseEvent) => {
  if (navigator.onLine || !(event.currentTarget instanceof HTMLAnchorElement))
    return;
  event.preventDefault();
  void goto(event.currentTarget.href, { shallow: true });
};
