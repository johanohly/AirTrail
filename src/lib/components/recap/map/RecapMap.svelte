<script lang="ts">
  import type { Map as MapLibreMap, MapMouseEvent } from 'maplibre-gl';
  import { mode } from 'mode-watcher';
  import type { Snippet } from 'svelte';
  import { MapLibre, GeoJSON, LineLayer, SymbolLayer } from 'svelte-maplibre';
  import { toStore } from 'svelte/store';

  import type { MapHover } from '#lib/components/map/AirportsArcsLayer.svelte';
  import { MapCredits, AirportsArcsLayer } from '#lib/components/map/index.ts';
  import { recapPerson, recapScope } from '#lib/components/recap/recap-url.ts';
  import { AIRPORT_DETAIL_LAYER_IDS } from '#lib/map/airport-style.ts';
  import {
    getConfiguredAppMapStyleUrl,
    getAppMapImages,
  } from '#lib/map/app-style.ts';
  import { flightPaths, partOf, routeLines } from '#lib/map/flight-path.ts';
  import { mapPreferences } from '#lib/map/map-preferences.svelte.ts';
  import { bindStyleLayerVisibility } from '#lib/map/runtime.ts';
  import type { YearMapData } from '#lib/recap/map-data.ts';
  import { appConfig, closeMapDetails } from '#lib/state.svelte.ts';
  import { trpc } from '#lib/trpc/index.ts';
  import { type FlightData, prepareFlightArcData } from '#lib/utils/index.ts';

  import AirportHoverCard from './AirportHoverCard.svelte';
  import AirportKeyboard from './AirportKeyboard.svelte';
  import AirportLabels from './AirportLabels.svelte';
  import type { Padding } from './camera';
  import { BLANK_SOURCE } from './label-space.svelte';
  import { createMapLayout, type Spot } from './map-layout.svelte';
  import type { RecapScene } from './recap-scene';

  let {
    geometry,
    flights,
    scene,
    flying,
    padding,
    covered,
    glide,
    still,
    children,
  }: {
    geometry: YearMapData;
    flights: FlightData[];
    scene: RecapScene;
    flying: { leg: number; t: number } | null;
    padding: Padding;
    covered: Padding;
    glide: number;
    still: boolean;
    children?: Snippet;
  } = $props();
  // The flight layer dims what isn't selected on the home map.
  closeMapDetails();
  const scope = $derived(recapScope(recapPerson()));
  const query = trpc.flightTrack.list.query(toStore(() => scope));
  const ids = $derived(new Set(flights.map((f) => f.id)));
  const tracks = $derived(
    ($query.data ?? []).filter((t) => ids.has(t.flightId)),
  );

  const projection = $derived(mapPreferences.projection);
  const basemap = $derived(mapPreferences.basemap);
  const { lit, quiet, dotted } = $derived(scene);
  let loaded = $state(false);
  let map = $state.raw<MapLibreMap>();
  let host = $state<HTMLElement>();
  let width = $state(0);
  let height = $state(0);

  const currentTheme = $derived(mode.current ?? 'light');
  const style = $derived(
    getConfiguredAppMapStyleUrl(currentTheme, appConfig.config?.map, basemap),
  );
  $effect(() => {
    if (!map) return;
    return bindStyleLayerVisibility(
      map,
      AIRPORT_DETAIL_LAYER_IDS,
      basemap === 'default' &&
        mapPreferences.airportOverlayDetail === 'detailed'
        ? 'visible'
        : 'none',
    );
  });
  const images = $derived(getAppMapImages(currentTheme));

  const routes = $derived.by(() => {
    const tracksById = new Map(
      tracks.map((track) => [track.flightId, track.coordinates]),
    );
    return flightPaths(geometry, (index) => {
      const flight = flights[index];
      return flight && mapPreferences.routeDisplay === 'tracks'
        ? tracksById.get(flight.id)
        : undefined;
    });
  });
  const viewport = $derived({
    map,
    loaded,
    width,
    height,
    projection,
    padding,
    covered,
  });
  const layout = createMapLayout(
    () => viewport,
    () => ({ geometry, routes, scene }),
    { motion: () => ({ still, glide }) },
  );
  const quietLines = $derived(routeLines(routes, quiet));
  const litFlights = $derived(lit.flatMap((i) => flights[i] ?? []));
  const arcs = $derived(prepareFlightArcData(litFlights));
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

  const plane = $derived.by(() => {
    // MapLibre changes its projection without changing the map reference.
    void layout.spots;
    return layout.plane(flown);
  });
  let hover = $state.raw<MapHover | null>(null);
  let nearbyAirport = $state<number | null>(null);
  let tapped = $state<number | null>(null);
  let focused = $state<number | null>(null);
  const active = $derived.by(() => {
    if (hover && 'country' in hover.data) return hover.data.id;
    const nearest = hover ? null : nearbyAirport;
    return nearest ?? focused ?? tapped;
  });
  const nearest = (point: Spot, reach: number) => {
    let best: number | null = null;
    for (const [key, spot] of layout.spots) {
      const away = Math.hypot(spot.x - point.x, spot.y - point.y);
      if (away < reach) [best, reach] = [key, away];
    }
    return best;
  };
  $effect(() => {
    const currentMap = map;
    if (!currentMap) return;
    const move = (e: MapMouseEvent) => {
      nearbyAirport = nearest(e.point, 12);
    };
    const leave = () => {
      nearbyAirport = null;
    };
    const press = (e: MapMouseEvent) => {
      const hit = nearest(e.point, 24);
      tapped = hit === tapped ? null : hit;
    };
    const canvas = currentMap.getCanvas();
    // A finger has no hover, but browsers send one move before each tap.
    if (matchMedia('(hover: hover)').matches) currentMap.on('mousemove', move);
    canvas.addEventListener('pointerleave', leave);
    currentMap.on('click', press);
    return () => {
      currentMap.off('mousemove', move);
      canvas.removeEventListener('pointerleave', leave);
      currentMap.off('click', press);
    };
  });
  // A new scene starts without the last one's pick.
  $effect(() => {
    if (layout.frameKey) {
      tapped = null;
      hover = null;
      nearbyAirport = null;
    }
  });

  $effect(() => {
    layout.active = active;
  });
  $effect(() => {
    void geometry;
    tapped = null;
  });
  export const instance = () => map;
  export const refit = layout.refit;
</script>

<svelte:window
  onscroll={() => {
    hover = null;
  }}
/>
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
    diffStyleUpdates={loaded}
    projection={{ type: projection }}
    {images}
    maxPitch={0}
    dragRotate={false}
    cooperativeGestures
    interactive
    attributionControl={false}
    class="relative h-full"
    onload={() => {
      map?.touchPitch.disable();
      map?.keyboard.disableRotation();
      map?.touchZoomRotate.disableRotation();
    }}
  >
    <MapCredits />
    <AirportsArcsLayer
      flights={litFlights}
      flightArcs={arcs}
      flightTracks={tracks}
      onHover={(next) => {
        hover = next;
      }}
    />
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
    <GeoJSON id={BLANK_SOURCE} data={layout.labelSpace.data}>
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
  <AirportLabels {layout} {dotted} {plane} />
  <AirportKeyboard
    {viewport}
    {geometry}
    {still}
    spots={layout.spots}
    bind:focused
  />
</div>
{#if hover && host}
  <AirportHoverCard {hover} {host} />
{/if}
