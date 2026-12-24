import type { FeatureCollection, Point } from 'geojson';
import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl';

import type { YearMapData } from '#lib/recap/share-data.ts';

import { type Placed, spaceOf } from './label-placement';

type Frame = { width: number; height: number; bottom: number };

/*
 * The names and dots are drawn over the map, so the map doesn't know about
 * them and would set a country's name half underneath. Empty symbols of the
 * same size take that space in its own label placement.
 */
const BLANK = 'recap-blank-';
export const BLANK_SOURCE = 'recap-blanks';
const EMPTY: FeatureCollection<Point> = {
  type: 'FeatureCollection',
  features: [],
};
export const createLabelSpace = () => {
  let blanks = $state.raw(EMPTY);
  let blanksShown: FeatureCollection<Point> | null = null;
  // A new style comes with new sources.
  let blankSource: GeoJSONSource | undefined;
  let blanksSeen = '';
  const blank = (
    w: number,
    h: number,
    anchor: string,
    coordinates: [number, number],
  ) => ({
    type: 'Feature' as const,
    properties: { image: `${BLANK}${Math.round(w)}x${Math.round(h)}`, anchor },
    geometry: { type: 'Point' as const, coordinates },
  });
  /** On an image, the edges and the covered parts take no names either. */
  const frameBoxes = (m: MapLibreMap, { width, height, bottom }: Frame) => {
    const box = (x: number, y: number, w: number, h: number) => ({
      w,
      h,
      coordinates: m.unproject([x + w / 2, y + h / 2]).toArray(),
    });
    return [
      box(0, 0, width, 40),
      box(0, height - bottom, width, bottom),
      box(0, 0, 6, height),
      box(width - 6, 0, 6, height),
    ];
  };
  const reserve = (
    map: MapLibreMap,
    labels: Placed[],
    named: number[],
    stopsById: Map<number, YearMapData['stops'][number]>,
    frame: Frame | null,
  ) => {
    const boxes = [
      ...labels.map((l) => ({ key: l.key, ...spaceOf(l) })),
      ...named.map((key) => ({ key, w: 14, h: 14, anchor: 'center' })),
    ];
    const camera = frame ? `${map.getCenter()}${map.getZoom()}` : '';
    const seen =
      camera + boxes.map((b) => [b.key, b.w, b.anchor].join()).join('|');
    if (seen === blanksSeen) return;
    blanksSeen = seen;
    blanks = {
      type: 'FeatureCollection',
      features: [...(frame ? frameBoxes(map, frame) : []), ...boxes].flatMap(
        (b) => {
          if ('coordinates' in b)
            return [blank(b.w, b.h, 'center', b.coordinates)];
          const stop = stopsById.get(b.key);
          return stop ? [blank(b.w, b.h, b.anchor, [stop.lon, stop.lat])] : [];
        },
      ),
    };
  };
  /** Before the data, or the map leaves out what it has no image for yet. */
  const supply = (m: MapLibreMap, id: string) => {
    if (m.hasImage(id)) return;
    const [w, h] = id.slice(BLANK.length).split('x').map(Number) as [
      number,
      number,
    ];
    m.addImage(id, {
      width: w,
      height: h,
      data: new Uint8ClampedArray(w * h * 4),
    });
  };

  const sync = (m: MapLibreMap) => {
    // Set directly as well: the component misses data that changes while it is
    // still adding its source.
    const source = m.getSource<GeoJSONSource>(BLANK_SOURCE);
    if (source && (blanksShown !== blanks || source !== blankSource)) {
      blanksShown = blanks;
      blankSource = source;
      for (const f of blanks.features) supply(m, f.properties!.image);
      source.setData(blanks);
    }
  };
  return {
    reserve,
    sync,
    get data() {
      return blanks;
    },
    get settled() {
      return blanksShown === blanks;
    },
  };
};
