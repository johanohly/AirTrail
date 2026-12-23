<script lang="ts">
  import { convertFilter } from '@maplibre/maplibre-gl-style-spec';
  import { mode } from 'mode-watcher';
  import { geoDistance } from 'd3-geo';
  import { Flight } from '@o7/icon/material/solid';
  import {
    type ExpressionSpecification,
    type FilterSpecification,
    type GeoJSONSource,
    LngLat,
    type Map as MapLibreMap,
    type MapMouseEvent,
  } from 'maplibre-gl';
  import type { FeatureCollection, Point } from 'geojson';
  import { type Snippet, untrack, onDestroy } from 'svelte';
  import { MapLibre, GeoJSON, LineLayer, SymbolLayer } from 'svelte-maplibre';

  import type { YearMapData } from '#lib/recap/map-data.ts';
  import { appConfig } from '#lib/state.svelte.ts';
  import {
    getConfiguredAppMapStyleUrl,
    getAppMapImages,
  } from '#lib/map/app-style.ts';
  import { AIRPORT_DETAIL_LAYER_IDS } from '#lib/map/airport-style.ts';
  import { bindStyleLayerVisibility } from '#lib/map/runtime.ts';
  import { exposeRenderState } from '#lib/map/render-state.ts';
  import { registerPmtilesProtocol } from '#lib/map/pmtiles.ts';
  import { Button } from '#lib/components/ui/button/index.ts';
  import {
    forgetWidths,
    type Label,
    LABEL_HEIGHT,
    type Placed,
    placeLabels,
    spaceOf,
  } from './labels';
  import HoverCard from './HoverCard.svelte';
  import { type MapPaint, repaint } from './paint';
  import { flightPath, partOf } from './path';

  import type { MapHover } from '#lib/components/map/AirportsArcsLayer.svelte';
  import { MapCredits, AirportsArcsLayer } from '#lib/components/map/index.ts';
  import { fitShapeBounds, type FitShape } from '#lib/map/fit-geometry.ts';

  import { globeCameraForShape, globeHorizon } from '#lib/map/globe-fit.ts';
  import { mapPreferences } from '#lib/map/map-preferences.svelte.ts';
  import type { FlightTrackRow } from '#lib/track/schema.ts';
  import { type FlightData, prepareFlightArcData } from '#lib/utils/index.ts';

  type Padding = { top: number; right: number; bottom: number; left: number };

  let {
    geometry,
    flights = [],
    tracks = [],
    lit,
    quiet = [],
    flying = null,
    frame,
    named,
    dotted,
    padding,
    covered = { top: 0, right: 0, bottom: 0, left: 0 },
    glide = 1100,
    interactive = false,
    still = false,
    theme,
    paint,
    children,
  }: {
    geometry: YearMapData;
    flights?: FlightData[];
    tracks?: FlightTrackRow[];
    /** Flights in full colour, drawn by the app's own layer. */
    lit: number[];
    /** Flights kept as a faint line. */
    quiet?: number[];
    flying?: { leg: number; t: number } | null;
    /** Flights the camera keeps in view. */
    frame: number[];
    /** Airports to name, most important first. */
    named: number[];
    /** New airports that have been reached. */
    dotted: number[];
    padding: Padding;
    /** Edges of the map that lie under a pane, where a name can't be read. */
    covered?: Padding;
    /** Milliseconds the camera takes to a new frame. */
    glide?: number;
    /** Names and cards for the airports under the pointer, finger or focus. */
    interactive?: boolean;
    /** Cut instead of moving the camera. */
    still?: boolean;
    theme?: 'light' | 'dark';
    /** Repaints the basemap and the routes, for the share image. */
    paint?: MapPaint;
    children?: Snippet;
  } = $props();

  // Two short flights would otherwise fill the map with one strait.
  const MAX_ZOOM = 5.4;

  // Not a bindable prop: one that no parent binds is reset to undefined each
  // time the props spread beside it change, which empties the map.
  let map = $state.raw<MapLibreMap>();
  let host = $state<HTMLElement>();
  let width = $state(0);
  let height = $state(0);

  onDestroy(registerPmtilesProtocol());
  $effect(() => {
    if (map) return exposeRenderState(map);
  });
  const currentTheme = $derived(theme ?? mode.current ?? 'light');
  const style = $derived(
    getConfiguredAppMapStyleUrl(
      currentTheme,
      appConfig.config?.map,
      mapPreferences.basemap,
    ),
  );
  $effect(() => {
    if (!map) return;
    return bindStyleLayerVisibility(
      map,
      AIRPORT_DETAIL_LAYER_IDS,
      mapPreferences.basemap === 'default' &&
        mapPreferences.airportOverlayDetail === 'detailed'
        ? 'visible'
        : 'none',
    );
  });
  const projection = $derived({ type: mapPreferences.projection });
  const images = $derived(getAppMapImages(currentTheme));
  const stopsById = $derived(new Map(geometry.stops.map((s) => [s.id, s])));
  const cities = $derived(Map.groupBy(geometry.stops, (s) => s.city));
  const routes = $derived.by(() => {
    const trackOf = new Map(tracks.map((t) => [t.flightId, t.coordinates]));
    return geometry.routes.map(({ from, to }, i) => {
      const flight = flights[i];
      const track =
        flight && mapPreferences.routeDisplay === 'tracks'
          ? trackOf.get(flight.id)
          : undefined;
      const route = from && to ? { from, to } : null;
      return { route, track, path: route ? flightPath(route, track) : null };
    });
  });
  const litFlights = $derived(lit.flatMap((i) => flights[i] ?? []));
  const arcs = $derived(prepareFlightArcData(litFlights));
  const linesOf = (ids: number[]) => ({
    type: 'FeatureCollection' as const,
    features: ids.flatMap((id) => {
      const path = routes[id]?.path;
      return path
        ? [
            {
              type: 'Feature' as const,
              properties: {},
              geometry: {
                type: 'LineString' as const,
                coordinates: path.points,
              },
            },
          ]
        : [];
    }),
  });

  const quietLines = $derived(linesOf(quiet));
  const paintedLines = $derived(linesOf(lit));

  const flown = $derived.by(() => {
    const path = flying && routes[flying.leg]?.path;
    return path ? partOf(path, ease(flying!.t)) : null;
  });
  const flownLine = $derived({
    type: 'Feature' as const,
    properties: {},
    geometry: { type: 'LineString' as const, coordinates: flown ?? [] },
  });
  // The arc runs from blue to violet, so a part of it stops part of the way.
  const tip = $derived.by(() => {
    const t = flying ? ease(flying.t) : 0;
    const mix = (a: number, b: number) => Math.round(a + (b - a) * t);
    return `rgb(${mix(59, 139)},${mix(130, 92)},${mix(246, 246)})`;
  });

  const ease = (t: number) => {
    return t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2;
  };

  const target = (m: MapLibreMap) => {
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
    if (mapPreferences.projection === 'globe')
      return globeCameraForShape(shape, { width, height, padding }, MAX_ZOOM);
    const bounds = fitShapeBounds(shape);
    return bounds && m.cameraForBounds(bounds, { padding, maxZoom: MAX_ZOOM });
  };

  let loaded = $state(false);
  const frameKey = $derived(frame.join());
  let sizeSeen = '';
  $effect(() => {
    const m = map;
    void [padding, projection];
    if (!m || !loaded || !width || !height || !frameKey || !routes.length)
      return;
    untrack(() => {
      // MapLibre's own resize observer can run after the pane has measured
      // its new bounds. Fit against the new canvas, not the previous one.
      const size = `${width}x${height}`;
      if (size !== sizeSeen) m.resize();
      const to = target(m);
      if (!to?.center || to.zoom === undefined) return;
      const camera = {
        center: to.center,
        zoom: to.zoom,
        ...(projection.type === 'globe' ? { padding } : {}),
      };
      if (still || size !== sizeSeen) m.jumpTo(camera);
      else m.flyTo({ ...camera, duration: glide, essential: true });
      sides.clear();
      sizeSeen = size;
    });
  });

  type Spot = { x: number; y: number };
  let dots = $state.raw<(Spot & { key: number })[]>([]);
  let labels = $state.raw<Placed[]>([]);
  let spots = $state.raw(new Map<number, Spot>());
  let plane = $state.raw<(Spot & { angle: number }) | null>(null);
  const sides = new Map<number, number>();

  const project = (m: MapLibreMap, lon: number, lat: number): Spot | null => {
    const at = new LngLat(lon, lat);
    if (mapPreferences.projection === 'globe') {
      const { lng, lat: middle } = m.getCenter();
      const horizon = globeHorizon(m.getZoom(), middle, height);
      if (geoDistance([lng, middle], [lon, lat]) > Math.min(1.25, horizon))
        return null;
    } else {
      const turns = Math.round((m.getCenter().lng - lon) / 360);
      at.lng += turns * 360;
    }
    return m.project(at);
  };

  const samples = $derived(
    lit.flatMap((id) => {
      const points = routes[id]?.path?.points ?? [];
      const step = Math.max(4, Math.ceil(points.length / 30));
      return points.filter((_, i) => i % step === 0);
    }),
  );

  const placeMarks = () => {
    const m = map;
    if (!m || !loaded) return;
    spots = new Map(
      geometry.stops.flatMap((s) => {
        const spot = project(m, s.lon, s.lat);
        return spot ? [[s.id, spot] as const] : [];
      }),
    );
    dots = dotted.flatMap((key) => {
      const spot = spots.get(key);
      return spot ? [{ key, x: spot.x, y: spot.y }] : [];
    });
    const order =
      active !== null && spots.has(active)
        ? [active, ...named.filter((key) => key !== active)]
        : named;
    const wanted = order.flatMap((key): Label[] => {
      const spot = spots.get(key);
      const stop = stopsById.get(key);
      return spot && stop
        ? [
            {
              key,
              text:
                key === active || cities.get(stop.city)!.length > 1
                  ? `${stop.city} ${stop.code}`
                  : stop.city,
              x: spot.x,
              y: spot.y,
            },
          ]
        : [];
    });
    const own = wanted.filter((w) => !dotted.includes(w.key));
    const marks = [...dots, ...own];
    const area: [number, number, number, number] = [
      covered.left + 4,
      covered.top + 4,
      width - covered.right - 4,
      height - covered.bottom - 4,
    ];
    const lines = samples.flatMap(([lon, lat]) => project(m, lon, lat) ?? []);
    labels = placeLabels(wanted, { marks, lines, area }, sides, active);
    // Pointing at an airport shouldn't make country names come and go.
    if (active === null) keepClear();
    // Set directly as well: the component misses data that changes while it is
    // still adding its source.
    const source = m.getSource<GeoJSONSource>(BLANK_SOURCE);
    if (source && (blanksShown !== blanks || source !== blankSource)) {
      blanksShown = blanks;
      blankSource = source;
      for (const f of blanks.features) supply(m, f.properties!.image);
      source.setData(blanks);
    }
    if (flown && flown.length > 1) {
      const [a, b] = flown.slice(-2) as [[number, number], [number, number]];
      const at = project(m, b[0], b[1]);
      const back = project(m, a[0], a[1]);
      plane =
        at && back
          ? {
              x: at.x,
              y: at.y,
              angle: (Math.atan2(at.y - back.y, at.x - back.x) * 180) / Math.PI,
            }
          : null;
    } else plane = null;
  };

  $effect(() => {
    const m = map;
    if (!m || !loaded) return;
    // Every render, since the globe settles into its shape without a move.
    m.on('render', placeMarks);
    return () => {
      m.off('render', placeMarks);
    };
  });
  $effect(() => {
    void [active, covered];
    if (
      map &&
      loaded &&
      width &&
      height &&
      named &&
      dotted &&
      flown !== undefined
    )
      untrack(placeMarks);
  });
  /*
   * The names and dots are drawn over the map, so the map doesn't know about
   * them and would set a country's name half underneath. Empty symbols of the
   * same size take that space in its own label placement.
   */
  const BLANK = 'recap-blank-';
  const BLANK_SOURCE = 'recap-blanks';
  const EMPTY: FeatureCollection<Point> = {
    type: 'FeatureCollection',
    features: [],
  };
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
  const frameBoxes = () => {
    const m = map;
    if (!paint || !m) return [];
    const box = (x: number, y: number, w: number, h: number) => ({
      w,
      h,
      at: m.unproject([x + w / 2, y + h / 2]).toArray(),
    });
    return [
      box(0, 0, width, 40),
      box(0, height - covered.bottom, width, covered.bottom),
      box(0, 0, 6, height),
      box(width - 6, 0, 6, height),
    ];
  };
  const keepClear = () => {
    const boxes = [
      ...labels.map((l) => ({ key: l.key, ...spaceOf(l) })),
      ...named.map((key) => ({ key, w: 14, h: 14, anchor: 'center' })),
    ];
    const at = paint && map ? `${map.getCenter()}${map.getZoom()}` : '';
    const seen = at + boxes.map((b) => [b.key, b.w, b.anchor].join()).join('|');
    if (seen === blanksSeen) return;
    blanksSeen = seen;
    blanks = {
      type: 'FeatureCollection',
      features: [...frameBoxes(), ...boxes].flatMap((b) => {
        if ('at' in b) return [blank(b.w, b.h, 'center', b.at)];
        const stop = stopsById.get(b.key);
        return stop ? [blank(b.w, b.h, b.anchor, [stop.lon, stop.lat])] : [];
      }),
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

  let hover = $state.raw<MapHover | null>(null);
  let near = $state<number | null>(null);
  let tapped = $state<number | null>(null);
  let focused = $state<number | null>(null);
  const active = $derived(
    hover && 'country' in hover.data
      ? hover.data.id
      : ((hover ? null : near) ?? focused ?? tapped),
  );
  const nearest = (at: Spot, reach: number) => {
    let best: number | null = null;
    for (const [key, spot] of spots) {
      const away = Math.hypot(spot.x - at.x, spot.y - at.y);
      if (away < reach) [best, reach] = [key, away];
    }
    return best;
  };
  $effect(() => {
    const m = map;
    if (!m || !interactive) return;
    const move = (e: MapMouseEvent) => (near = nearest(e.point, 12));
    const leave = () => (near = null);
    const press = (e: MapMouseEvent) => {
      const hit = nearest(e.point, 24);
      tapped = hit === tapped ? null : hit;
    };
    const canvas = m.getCanvas();
    // A finger has no hover, but browsers send one move before each tap.
    if (matchMedia('(hover: hover)').matches) m.on('mousemove', move);
    canvas.addEventListener('pointerleave', leave);
    m.on('click', press);
    return () => {
      m.off('mousemove', move);
      canvas.removeEventListener('pointerleave', leave);
      m.off('click', press);
    };
  });
  // A new scene starts without the last one's pick.
  $effect(() => {
    if (frameKey) {
      tapped = null;
      hover = null;
      near = null;
    }
  });

  // One stop for the Tab key, then the arrow keys in the order of the year.
  let cursor = $state(0);
  $effect(() => {
    if (geometry) {
      cursor = 0;
      tapped = null;
    }
  });
  let keys = $state<HTMLElement>();
  const step = (e: KeyboardEvent) => {
    const last = geometry.stops.length - 1;
    const to = {
      ArrowRight: cursor + 1,
      ArrowDown: cursor + 1,
      ArrowLeft: cursor - 1,
      ArrowUp: cursor - 1,
      Home: 0,
      End: last,
    }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    cursor = Math.max(0, Math.min(last, to));
    keys?.querySelectorAll('button')[cursor]?.focus({ preventScroll: true });
  };
  const focusOn = (index: number) => {
    const stop = geometry.stops[index]!;
    cursor = index;
    focused = stop.id;
    const spot = spots.get(stop.id);
    const seen =
      spot &&
      spot.x > covered.left &&
      spot.x < width - covered.right &&
      spot.y > covered.top &&
      spot.y < height - covered.bottom;
    if (map && !seen)
      map.easeTo({
        center: [stop.lon, stop.lat],
        duration: still ? 0 : 400,
        essential: true,
      });
  };

  // The basemap names cities too, once it is close enough. Ours take over.
  $effect(() => {
    const m = map;
    if (!m || !loaded) return;
    const names = geometry.stops
      .filter((s) => named.includes(s.id))
      .map((s) => s.city);
    const originals = new Map<string, FilterSpecification | null>();
    const ours = new Map<string, string>();
    const apply = () => {
      for (const layer of m.getStyle()?.layers ?? []) {
        if (
          layer.type !== 'symbol' ||
          (layer['source-layer'] !== 'place' &&
            layer['source-layer'] !== 'places')
        )
          continue;
        const { id } = layer;
        const own = m.getFilter(id) ?? null;
        // A new style brings its own filters, so only ours are left alone.
        if (ours.get(id) === JSON.stringify(own)) continue;
        originals.set(id, own);
        const other: ExpressionSpecification = [
          'any',
          ['==', ['coalesce', ['get', 'class'], ['get', 'kind']], 'country'],
          [
            '!',
            [
              'in',
              [
                'coalesce',
                ['get', 'name_en'],
                ['get', 'name:en'],
                ['get', 'name'],
              ],
              ['literal', names],
            ],
          ],
        ];
        // Protomaps uses legacy filters. MapLibre rejects a mix of syntaxes.
        const next: FilterSpecification =
          own == null ? other : ['all', convertFilter(own), other];
        ours.set(id, JSON.stringify(next));
        m.setFilter(id, next);
      }
    };
    apply();
    m.on('styledata', apply);
    return () => {
      m.off('styledata', apply);
      for (const [id, filter] of originals)
        if (m.getLayer(id)) m.setFilter(id, filter);
    };
  });
  $effect(() => {
    void document.fonts.ready.then(() => {
      forgetWidths();
      placeMarks();
    });
  });

  $effect(() => {
    const m = map;
    const colors = paint;
    if (!m || !loaded || !colors) return;
    const apply = () => {
      for (const layer of m.getStyle()?.layers ?? []) repaint(m, layer, colors);
    };
    apply();
    m.on('styledata', apply);
    return () => {
      m.off('styledata', apply);
    };
  });

  /** Brings the camera back after the map has been moved by hand. */
  export const refit = () => {
    const to = map && target(map);
    if (!map || !to?.center || to.zoom === undefined) return;
    const camera = {
      center: to.center,
      zoom: to.zoom,
      ...(projection.type === 'globe' ? { padding } : {}),
    };
    if (still) map.jumpTo(camera);
    else map.flyTo({ ...camera, duration: 700, essential: true });
  };

  export const instance = () => map;

  /** Whether the map shows the names and the size it is meant to have. */
  export const settled = () =>
    !!map?.loaded() &&
    blanksShown === blanks &&
    sizeSeen === `${host?.clientWidth}x${host?.clientHeight}`;

  /** What the overlay shows, for drawing the same onto an image. */
  export const marks = () => ({
    dots,
    labels,
    known: geometry.stops.flatMap((s) =>
      s.first ? [] : (spots.get(s.id) ?? []),
    ),
  });
</script>

<svelte:window onscroll={() => (hover = null)} />

<div
  bind:this={host}
  class="relative size-full overflow-hidden"
  bind:clientWidth={width}
  bind:clientHeight={height}
>
  <MapLibre
    bind:map
    bind:loaded
    {style}
    {projection}
    {images}
    maxPitch={0}
    dragRotate={false}
    cooperativeGestures
    {interactive}
    attributionControl={false}
    class="relative h-full"
    onload={() => {
      map?.touchPitch.disable();
      map?.keyboard.disableRotation();
      map?.touchZoomRotate.disableRotation();
    }}
  >
    {#if interactive}
      <MapCredits />
      <AirportsArcsLayer
        flights={litFlights}
        flightArcs={arcs}
        flightTracks={tracks}
        onHover={(next) => (hover = next)}
      />
    {/if}
    <GeoJSON data={quietLines}>
      <LineLayer
        interactive={false}
        layout={{ 'line-cap': 'round' }}
        paint={{
          'line-color': '#71717a',
          'line-opacity': 0.45,
          'line-width': 1.5,
        }}
      />
    </GeoJSON>
    {#if paint}
      <GeoJSON data={paintedLines} tolerance={0}>
        <LineLayer
          interactive={false}
          layout={{ 'line-cap': 'round', 'line-join': 'round' }}
          paint={{ 'line-color': paint.route, 'line-width': 2.1 }}
        />
      </GeoJSON>
    {/if}
    <GeoJSON data={flownLine} lineMetrics>
      <LineLayer
        interactive={false}
        layout={{ 'line-cap': 'round' }}
        paint={{
          'line-gradient': [
            'interpolate',
            ['linear'],
            ['line-progress'],
            0,
            'rgb(59,130,246)',
            1,
            tip,
          ],
          'line-width': 3,
        }}
      />
    </GeoJSON>
    <GeoJSON id={BLANK_SOURCE} data={blanks}>
      <SymbolLayer
        interactive={false}
        layout={{
          'icon-image': ['get', 'image'],
          'icon-anchor': ['get', 'anchor'],
          'icon-allow-overlap': true,
        }}
      />
    </GeoJSON>
    {@render children?.()}
  </MapLibre>

  <div
    class="pointer-events-none absolute inset-0 z-2 overflow-hidden"
    aria-hidden="true"
  >
    {#each dots as d (d.key)}
      <span class="dot" style:translate="{d.x}px {d.y}px"></span>
    {/each}
    {#each labels as l (l.key)}
      <span
        class="name bg-background/95 dark:bg-dark-2/95"
        class:fresh={dotted.includes(l.key)}
        class:active={l.key === active}
        data-name={l.key}
        style:translate="{l.left}px {l.top}px"
        style:width="{l.width}px"
        style:height="{LABEL_HEIGHT}px"
      >
        {l.text}
      </span>
    {/each}
    {#if plane}
      <span
        class="plane"
        style:translate="{plane.x}px {plane.y}px"
        style:rotate="{plane.angle + 90}deg"
      >
        <Flight size={24} />
      </span>
    {/if}
  </div>

  {#if interactive}
    <div
      bind:this={keys}
      class="pointer-events-none absolute inset-0 z-2 overflow-hidden"
      role="group"
      aria-label="Airports on the map"
    >
      {#each geometry.stops as s, i (s.id)}
        {@const spot = focused === s.id ? spots.get(s.id) : undefined}
        <Button
          variant="ghost"
          class="key recap-airport p-0"
          tabindex={i === cursor ? 0 : -1}
          aria-label="{s.city} {s.code}, {s.countryName}{s.first
            ? ', new'
            : ''}, {s.uses === 1 ? '1 flight' : `${s.uses} flights`}"
          style="translate:{spot?.x ?? 0}px {spot?.y ?? 0}px"
          onfocus={() => focusOn(i)}
          onblur={() => (focused = null)}
          onkeydown={step}
        ></Button>
      {/each}
    </div>
  {/if}
</div>

{#if hover && host}
  <HoverCard {hover} {host} />
{/if}

<style>
  .dot,
  .name,
  .plane {
    position: absolute;
    top: 0;
    left: 0;
  }
  .dot {
    width: 11px;
    height: 11px;
    margin: -5.5px;
    border-radius: 50%;
    background: rgb(16 185 129);
    border: 2px solid var(--background);
    box-shadow: 0 0 0 1px rgb(16 185 129);
    animation: land 0.45s cubic-bezier(0.2, 1.4, 0.4, 1);
  }
  .name {
    display: grid;
    place-items: center;
    border-radius: 6px;
    font:
      500 11.5px/1 'Public Sans',
      sans-serif;
    white-space: nowrap;
    color: var(--muted-foreground);
    box-shadow: 0 0 0 1px var(--border);
    animation: appear 0.25s ease-out;
  }
  .name.fresh {
    color: var(--foreground);
    font-weight: 600;
  }
  .name.active {
    z-index: 1;
    color: var(--background);
    background: var(--foreground);
    box-shadow: none;
    font-weight: 600;
    animation: none;
  }
  :global(.key.recap-airport) {
    position: absolute;
    top: 0;
    left: 0;
    width: 22px;
    height: 22px;
    margin: -11px;
    border-radius: 50%;
    outline: none;
  }
  :global(.key.recap-airport:focus-visible) {
    box-shadow:
      0 0 0 2px var(--background),
      0 0 0 4px var(--foreground);
  }
  .plane {
    margin: -12px;
    color: var(--foreground);
    filter: drop-shadow(0 0 2px var(--background))
      drop-shadow(0 0 2px var(--background));
  }
  @keyframes land {
    from {
      scale: 0;
    }
  }
  @keyframes appear {
    from {
      opacity: 0;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .dot,
    .name {
      animation: none;
    }
  }
</style>
