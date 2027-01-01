<script lang="ts">
  import type {
    ExpressionSpecification,
    Map as MapLibreMap,
  } from 'maplibre-gl';
  import { mode } from 'mode-watcher';
  import { onDestroy, untrack } from 'svelte';
  import { prefersReducedMotion } from 'svelte/motion';
  import { CircleLayer, GeoJSON, LineLayer, MapLibre } from 'svelte-maplibre';

  import type { ImportSession } from '../../import-session.svelte';

  import MapCredits from '#lib/components/map/MapCredits.svelte';
  import type { Airport } from '#lib/db/types.ts';
  import {
    boundsOf,
    mapRoutes,
    routeEnds,
    routeLines,
    type MapFlight,
  } from '#lib/import/review/map-lines.ts';
  import {
    getAppMapImages,
    getConfiguredAppMapStyleUrl,
  } from '#lib/map/app-style.ts';
  import {
    countryShapesStyle,
    isOutsideSource,
    isWithoutBasemap,
  } from '#lib/map/country-shapes-style.ts';
  import type { Point } from '#lib/map/flight-path.ts';
  import { registerPmtilesProtocol } from '#lib/map/pmtiles.ts';
  import { appConfig } from '#lib/state.svelte.ts';
  import { trpc } from '#lib/trpc/index.ts';

  let { session, year }: { session: ImportSession; year: number | null } =
    $props();

  onDestroy(registerPmtilesProtocol());

  const ownFlights = trpc.flight.list.query({ scope: 'mine' });
  const isQuiet = (date: string | null) =>
    year !== null && !date?.startsWith(String(year));
  const flights = $derived<MapFlight[]>([
    ...($ownFlights.data ?? []).flatMap(({ from, to, date }) =>
      from && to
        ? [{ from, to, state: 'own' as const, isQuiet: isQuiet(date) }]
        : [],
    ),
    ...session.merged.flights.flatMap(({ from, to, date }, index) => {
      const { state } = session.statuses[index]!;
      if (!from || !to || !['new', 'unchecked', 'added'].includes(state))
        return [];
      const drawn = state === 'added' ? ('added' as const) : ('new' as const);
      // An importer leaves an airport out, or has all of it.
      const route = { from: from as Airport, to: to as Airport };
      return [{ ...route, state: drawn, isQuiet: isQuiet(date) }];
    }),
  ]);
  const paths = new Map<string, Point[]>();
  const routes = $derived(mapRoutes(flights, paths));
  const bounds = $derived(boundsOf(routes));

  let map = $state.raw<MapLibreMap>();
  let loaded = $state(false);

  let isOffline = $state(false);
  const style = $derived(
    isOffline
      ? countryShapesStyle(mode.current)
      : getConfiguredAppMapStyleUrl(mode.current, appConfig.config?.map),
  );
  const images = $derived(isOffline ? [] : getAppMapImages(mode.current));

  /** Outside sources that gave a tile, so a later failure is only a hiccup. */
  const reached = new Set<string>();
  let hasStyle = false;
  const onerror = ({
    error,
    sourceId,
  }: {
    error?: Error & { status?: number };
    sourceId?: string;
  }) => {
    // A server that answers is there, also when it doesn't have the tile. The
    // status is 0 or missing when nothing answered.
    const hasAnswered = !!error?.status && error.status < 500;
    if (hasAnswered || error?.name === 'AbortError') return;
    const isMapMissing = sourceId
      ? !reached.has(sourceId) && isOutsideSource(map!.getStyle(), sourceId)
      : !hasStyle;
    if (isMapMissing) isOffline = true;
  };
  $effect(() => {
    if (!map) return;
    const current = map;
    const checkStyle = () => {
      hasStyle = true;
      if (isWithoutBasemap(current.getStyle())) isOffline = true;
    };
    const noteTile = (event: { tile?: unknown; sourceId?: string }) => {
      if (event.tile && event.sourceId) reached.add(event.sourceId);
    };
    current.on('style.load', checkStyle);
    current.on('sourcedata', noteTile);
    return () => {
      current.off('style.load', checkStyle);
      current.off('sourcedata', noteTile);
    };
  });

  // One picture for a screen reader, and no stop for Tab: the counts and the
  // list of flights below say the same.
  $effect(() => {
    const canvas = map?.getCanvas();
    if (!canvas) return;
    canvas.setAttribute('role', 'img');
    canvas.setAttribute(
      'aria-label',
      'Map of the flights. The same flights are in the list below.',
    );
    canvas.tabIndex = -1;
  });

  let isFramed = false;
  const frame = $derived(bounds?.join(','));
  $effect(() => {
    if (!map || !loaded || !frame) return;
    const current = map;
    // Moving the map writes to state that MapLibre's component reads.
    untrack(() =>
      current.fitBounds(bounds!, {
        padding: 36,
        maxZoom: 6,
        duration: isFramed && !prefersReducedMotion.current ? 900 : 0,
      }),
    );
    isFramed = true;
  });

  const opacity = (lit: number): ExpressionSpecification => [
    'case',
    ['get', 'isQuiet'],
    0.12,
    lit,
  ];
  const only = (state: MapFlight['state']): ExpressionSpecification => [
    '==',
    ['get', 'state'],
    state,
  ];
  const OWN_COLOR = '#71717a';
  const FILE_COLOR = '#3b82f6';
</script>

<div class="relative h-72 overflow-hidden rounded-xl border max-sm:h-40">
  <MapLibre
    bind:map
    bind:loaded
    {style}
    {images}
    {onerror}
    diffStyleUpdates={loaded}
    maxPitch={0}
    dragRotate={false}
    cooperativeGestures
    attributionControl={false}
    class="relative h-full"
  >
    <MapCredits />
    <GeoJSON data={routeLines(routes)}>
      <LineLayer
        interactive={false}
        filter={only('own')}
        paint={{
          'line-color': OWN_COLOR,
          'line-opacity': opacity(0.55),
          'line-width': 1.25,
        }}
      />
      <LineLayer
        interactive={false}
        filter={only('new')}
        paint={{
          'line-color': FILE_COLOR,
          'line-opacity': opacity(0.95),
          'line-width': 1.75,
          'line-dasharray': [1.5, 1.5],
        }}
      />
      <LineLayer
        interactive={false}
        filter={only('added')}
        layout={{ 'line-cap': 'round' }}
        paint={{
          'line-color': FILE_COLOR,
          'line-opacity': opacity(1),
          'line-width': 2,
        }}
      />
    </GeoJSON>
    <GeoJSON data={routeEnds(routes)}>
      <CircleLayer
        interactive={false}
        paint={{
          'circle-radius': 2.5,
          'circle-color': ['case', only('own'), OWN_COLOR, FILE_COLOR],
          'circle-opacity': opacity(1),
        }}
      />
    </GeoJSON>
  </MapLibre>
</div>
