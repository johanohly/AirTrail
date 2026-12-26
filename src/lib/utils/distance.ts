import { LngLat, type LngLatLike } from 'maplibre-gl';

export const distanceBetween = (a: LngLatLike, b: LngLatLike): number => {
  const from = LngLat.convert(a);
  const to = LngLat.convert(b);
  return from.distanceTo(to);
};
