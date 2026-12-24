<script lang="ts">
  import type { ComponentProps } from 'svelte';
  import { writable } from 'svelte/store';
  import type { FlightScope } from '#lib/flight-scope.ts';
  import { mapPreferences } from '#lib/map/map-preferences.svelte.ts';
  import { closeMapDetails } from '#lib/state.svelte.ts';
  import { trpc } from '#lib/trpc/index.ts';
  import type { FlightData } from '#lib/utils/index.ts';

  import YearMap from './YearMap.svelte';

  let {
    yearMap = $bindable(),
    flights,
    ...props
  }: Omit<
    ComponentProps<typeof YearMap>,
    'tracks' | 'projection' | 'basemap'
  > & {
    yearMap?: YearMap;
    flights: FlightData[];
  } = $props();
  // The flight layer dims what isn't selected on the home map.
  closeMapDetails();
  const query = trpc.flightTrack.list.query(
    writable<FlightScope>({ scope: 'mine' }),
  );
  const ids = $derived(new Set(flights.map((f) => f.id)));
  const tracks = $derived(
    ($query.data ?? []).filter((t) => ids.has(t.flightId)),
  );
</script>

<YearMap
  bind:this={yearMap}
  {flights}
  {tracks}
  projection={mapPreferences.projection}
  basemap={mapPreferences.basemap}
  interactive
  {...props}
/>
