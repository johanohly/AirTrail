import { geoDistance } from 'd3-geo';
import { LngLat, type Map as MapLibreMap } from 'maplibre-gl';
import { onDestroy, untrack } from 'svelte';

import { globeHorizon } from '#lib/map/globe-fit.ts';
import { registerPmtilesProtocol } from '#lib/map/pmtiles.ts';
import { exposeRenderState } from '#lib/map/render-state.ts';
import type { YearMapData } from '#lib/recap/map-data.ts';

import { cameraTarget, type Viewport } from './camera';
import { hideCities } from './city-labels';
import type { FlightPaths, Point } from './flight-path';
import {
  forgetWidths,
  type Label,
  type Placed,
  placeLabels,
} from './label-placement';
import { createLabelSpace } from './label-space.svelte';
import type { RecapScene } from './recap-scene';

export type Spot = { x: number; y: number };

const project = (
  map: MapLibreMap,
  { projection, height }: Viewport,
  lon: number,
  lat: number,
): Spot | null => {
  const position = new LngLat(lon, lat);
  if (projection === 'globe') {
    const { lng, lat: middle } = map.getCenter();
    const horizon = globeHorizon(map.getZoom(), middle, height);
    if (geoDistance([lng, middle], [lon, lat]) > Math.min(1.25, horizon))
      return null;
  } else {
    const turns = Math.round((map.getCenter().lng - lon) / 360);
    position.lng += turns * 360;
  }
  return map.project(position);
};

type MapContent = {
  geometry: YearMapData;
  routes: FlightPaths;
  scene: RecapScene;
};
type CameraMotion = { still: boolean; glide: number };

export const createMapLayout = (
  getViewport: () => Viewport,
  getContent: () => MapContent,
  {
    motion,
    keepEdgesClear = false,
  }: {
    motion?: () => CameraMotion;
    /** No basemap names cut off by the edge, for a picture. */
    keepEdgesClear?: boolean;
  } = {},
) => {
  const viewport = $derived(getViewport());
  const { map, loaded, width, height, projection, padding, covered } =
    $derived(viewport);
  const { geometry, routes, scene } = $derived(getContent());
  const { lit, frame, dotted, named } = $derived(scene);
  let active = $state<number | null>(null);
  onDestroy(registerPmtilesProtocol());
  $effect(() => {
    if (map) return exposeRenderState(map);
  });
  const stopsById = $derived(new Map(geometry.stops.map((s) => [s.id, s])));
  const cities = $derived(Map.groupBy(geometry.stops, (s) => s.city));

  const target = (map: MapLibreMap) =>
    cameraTarget(map, viewport, geometry, routes, frame);
  const moveCamera = (map: MapLibreMap, duration: number | null) => {
    const to = target(map);
    if (!to?.center || to.zoom === undefined) return false;
    const camera = {
      center: to.center,
      zoom: to.zoom,
      ...(projection === 'globe' ? { padding } : {}),
    };
    if (duration === null) map.jumpTo(camera);
    else map.flyTo({ ...camera, duration, essential: true });
    return true;
  };
  const frameKey = $derived(frame.join());
  let sizeSeen = '';
  $effect(() => {
    const currentMap = map;
    void [padding, projection];
    if (
      !currentMap ||
      !loaded ||
      !width ||
      !height ||
      !frameKey ||
      !routes.length
    )
      return;
    untrack(() => {
      // MapLibre's own resize observer can run after the pane has measured
      // its new bounds. Fit against the new canvas, not the previous one.
      const size = `${width}x${height}`;
      if (size !== sizeSeen) currentMap.resize();

      const animation = motion?.();
      const animate = animation && !animation.still && size === sizeSeen;
      if (!moveCamera(currentMap, animate ? animation.glide : null)) return;
      sides.clear();
      sizeSeen = size;
    });
  });
  let dots = $state.raw<(Spot & { key: number })[]>([]);
  let labels = $state.raw<Placed[]>([]);
  let spots = $state.raw(new Map<number, Spot>());
  const sides = new Map<number, number>();
  const projectPoint = (map: MapLibreMap, lon: number, lat: number) =>
    project(map, viewport, lon, lat);
  const samples = $derived(
    lit.flatMap((id) => {
      const points = routes[id]?.path?.points ?? [];
      const step = Math.max(4, Math.ceil(points.length / 30));
      return points.filter((_, i) => i % step === 0);
    }),
  );

  const airportLabels = () => {
    const order =
      active !== null && spots.has(active)
        ? [active, ...named.filter((key) => key !== active)]
        : named;
    return order.flatMap((key): Label[] => {
      const spot = spots.get(key);
      const stop = stopsById.get(key);
      if (!spot || !stop) return [];
      return [
        {
          key,
          text:
            key === active || cities.get(stop.city)!.length > 1
              ? `${stop.city} ${stop.code}`
              : stop.city,
          x: spot.x,
          y: spot.y,
        },
      ];
    });
  };
  const placeMarks = () => {
    const currentMap = map;
    if (!currentMap || !loaded) return;
    spots = new Map(
      geometry.stops.flatMap((s) => {
        const spot = projectPoint(currentMap, s.lon, s.lat);
        return spot ? [[s.id, spot] as const] : [];
      }),
    );
    dots = dotted.flatMap((key) => {
      const spot = spots.get(key);
      return spot ? [{ key, x: spot.x, y: spot.y }] : [];
    });

    const wanted = airportLabels();
    const own = wanted.filter((w) => !dotted.includes(w.key));
    const marks = [...dots, ...own];
    const area: [number, number, number, number] = [
      covered.left + 4,
      covered.top + 4,
      width - covered.right - 4,
      height - covered.bottom - 4,
    ];
    const lines = samples.flatMap(
      ([lon, lat]) => projectPoint(currentMap, lon, lat) ?? [],
    );
    labels = placeLabels(wanted, { marks, lines, area }, sides, active);
    // Pointing at an airport shouldn't make country names come and go.
    if (active === null)
      labelSpace.reserve(
        currentMap,
        labels,
        named,
        stopsById,
        keepEdgesClear ? { width, height, bottom: covered.bottom } : null,
      );
    labelSpace.sync(currentMap);
  };
  $effect(() => {
    const currentMap = map;
    if (!currentMap || !loaded) return;
    // Every render, since the globe settles into its shape without a move.
    currentMap.on('render', placeMarks);
    return () => {
      currentMap.off('render', placeMarks);
    };
  });
  $effect(() => {
    void [active, covered];
    if (map && loaded && width && height && named && dotted)
      untrack(placeMarks);
  });
  const labelSpace = createLabelSpace();

  $effect(() => {
    const currentMap = map;
    if (!currentMap || !loaded) return;
    const names = geometry.stops
      .filter((s) => named.includes(s.id))
      .map((s) => s.city);
    return hideCities(currentMap, names);
  });
  $effect(() => {
    void document.fonts.ready.then(() => {
      forgetWidths();
      placeMarks();
    });
  });

  return {
    get dots() {
      return dots;
    },
    get spots() {
      return spots;
    },
    get labels() {
      return labels;
    },
    get active() {
      return active;
    },
    set active(id: number | null) {
      active = id;
    },
    get frameKey() {
      return frameKey;
    },
    get size() {
      return sizeSeen;
    },
    labelSpace,
    refit() {
      const animation = motion?.();
      if (map) moveCamera(map, animation && !animation.still ? 700 : null);
    },
    plane(flown: Point[] | null) {
      if (!map || !loaded || !flown || flown.length < 2) return null;
      const tip = projectPoint(map, ...flown.at(-1)!);
      const previous = projectPoint(map, ...flown.at(-2)!);
      if (!tip || !previous) return null;
      return {
        x: tip.x,
        y: tip.y,
        angle:
          (Math.atan2(tip.y - previous.y, tip.x - previous.x) * 180) / Math.PI,
      };
    },
  };
};
export type MapLayout = ReturnType<typeof createMapLayout>;
