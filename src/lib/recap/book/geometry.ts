import type { MultiPolygon } from 'geojson';

const chunks = import.meta.glob<Record<string, string[][]>>(
  './outlines/*.json',
  { import: 'default' },
);
const shapes = new Map<string, MultiPolygon>();

const decodeRing = (encoded: string) => {
  let i = 0;
  const delta = () => {
    let n = 0,
      shift = 0;
    let bits: number;
    do {
      bits = encoded.charCodeAt(i++) - 63;
      n |= (bits & 31) << shift;
      shift += 5;
    } while (bits >= 32);
    return (n >>> 1) ^ -(n & 1);
  };
  let x = 0,
    y = 0;
  const ring: number[][] = [];
  while (i < encoded.length)
    ring.push([(x += delta()) / 1000, (y += delta()) / 1000]);
  return ring;
};

export const loadShape = async (id: string) => {
  if (shapes.has(id)) return;
  const key = id === 'land' ? id : id[0];
  const load = chunks[`./outlines/${key}.json`];
  if (!load) return;
  try {
    const polygons = (await load())[id];
    if (polygons)
      shapes.set(id, {
        type: 'MultiPolygon',
        coordinates: polygons.map((p) => p.map(decodeRing)),
      });
  } catch {
    // An offline page can still show the routes and country codes.
  }
};

export const shapeOf = (id: string) => shapes.get(id);
