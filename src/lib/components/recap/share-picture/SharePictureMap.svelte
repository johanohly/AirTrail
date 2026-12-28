<script lang="ts">
  import type { Map as MapLibreMap, StyleSpecification } from 'maplibre-gl';
  import {
    BackgroundLayer,
    MapLibre,
    GeoJSON,
    LineLayer,
    SymbolLayer,
  } from 'svelte-maplibre';

  import type { Padding } from '#lib/components/recap/map/camera.ts';
  import {
    flightPaths,
    routeLines,
  } from '#lib/components/recap/map/flight-path.ts';
  import { BLANK_SOURCE } from '#lib/components/recap/map/label-space.svelte.ts';
  import { createMapLayout } from '#lib/components/recap/map/map-layout.svelte.ts';
  import type { YearMapData } from '#lib/recap/map-data.ts';
  import type { ShareData } from '#lib/recap/share-data.ts';

  import {
    hasWater,
    paintBasemap,
    type BasemapMode,
    type MapPaint,
  } from './basemap-colors';
  import type { PictureMap } from './picture-options';

  let {
    geometry,
    paths,
    projection,
    basemap,
    routeDisplay,
    style,
    padding,
    paint,
  }: PictureMap & {
    geometry: YearMapData;
    paths: ShareData['paths'];
    style: StyleSpecification;
    padding: Padding;
    paint: MapPaint;
  } = $props();

  let map = $state.raw<MapLibreMap>();
  let host = $state<HTMLElement>();
  let width = $state(0);
  let height = $state(0);

  let loaded = $state(false);
  const basemapMode = $derived.by((): BasemapMode => {
    if (basemap === 'satellite') return 'satellite';
    if (loaded && map && hasWater(map.getStyle().layers)) return 'vector';
    return 'original';
  });

  const covered = $derived({ ...padding, top: 40, right: 8, left: 8 });
  const routes = $derived(
    flightPaths(geometry, (index) =>
      routeDisplay === 'tracks' ? (paths[index] ?? undefined) : undefined,
    ),
  );
  const indices = $derived(routes.map((_, index) => index));
  const scene = $derived({
    lit: indices,
    frame: indices,
    quiet: [],
    named: geometry.named,
    dotted: geometry.fresh,
  });
  const layout = createMapLayout(
    () => ({ map, loaded, width, height, projection, padding, covered }),
    () => ({ geometry, routes, scene }),
    { keepEdgesClear: true },
  );
  const paintedLines = $derived(routeLines(routes, indices));
  $effect(() => {
    if (!map || !loaded) return;
    return paintBasemap(map, paint, basemapMode);
  });

  export const instance = () => map;

  /** Whether the map shows the names and the size it is meant to have. */
  export const settled = () =>
    !!map?.loaded() &&
    layout.labelSpace.settled &&
    layout.size === `${host?.clientWidth}x${host?.clientHeight}`;

  /** What the overlay shows, for drawing the same onto an image. */
  export const marks = () => ({
    dots: layout.dots,
    labels: layout.labels,
    known: geometry.stops.flatMap((s) =>
      s.first ? [] : (layout.spots.get(s.id) ?? []),
    ),
  });
</script>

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
    projection={{ type: projection }}
    images={[]}
    maxPitch={0}
    dragRotate={false}
    cooperativeGestures
    interactive={false}
    attributionControl={false}
    class="relative h-full"
    onload={() => {
      map?.touchPitch.disable();
      map?.keyboard.disableRotation();
      map?.touchZoomRotate.disableRotation();
    }}
  >
    {#if basemapMode !== 'vector'}
      <BackgroundLayer
        interactive={false}
        paint={{
          'background-color': paint.water,
          'background-opacity': basemapMode === 'satellite' ? paint.tint : 0.48,
        }}
      />
    {/if}
    <GeoJSON data={paintedLines} tolerance={0}>
      <LineLayer
        interactive={false}
        layout={{ 'line-cap': 'round', 'line-join': 'round' }}
        paint={{ 'line-color': paint.route, 'line-width': 2.1 }}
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
  </MapLibre>
</div>
