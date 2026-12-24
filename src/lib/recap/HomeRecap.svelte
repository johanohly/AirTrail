<script lang="ts">
  import { untrack } from 'svelte';
  import { completedLog } from './data';
  import { recapSeason } from './season';
  import { recordStamps } from './stamp-moment.svelte';
  import { mapDetailsState, openModalsState } from '#lib/state.svelte.ts';
  import { trpc } from '#lib/trpc/index.ts';
  import type { FlightData } from '#lib/utils/data/data.ts';

  let {
    flights,
    userId,
    now,
  }: { flights: FlightData[]; userId: string; now: Date } = $props();
  // A scope switch can remount this with a cached flight list. A newer
  // account snapshot could mistake another device's additions for deletions.
  const account = trpc.recap.state.query(
    { userId: untrack(() => userId) },
    { staleTime: Infinity },
  );
  const log = $derived(completedLog(flights, userId, now));
  const season = $derived(recapSeason(now));
  const busy = $derived(
    openModalsState.addFlight ||
      openModalsState.listFlights ||
      openModalsState.statistics ||
      openModalsState.settings ||
      !!mapDetailsState.selection,
  );

  $effect(() => {
    if (!$account.isSuccess || $account.isFetching) return;
    if (!$account.data || busy) {
      void recordStamps(userId, log, busy);
      return;
    }
    // Leave the map's first frame free of sorting and timeline calculations.
    void [flights, now];
    const timer = setTimeout(() => void recordStamps(userId, log, false), 1100);
    return () => clearTimeout(timer);
  });
</script>

{#if season && $account.data && $account.data.dismissedYear !== season.year && log.some((f) => f.date!.getFullYear() === season.year)}
  {#await import('./MapPassport.svelte') then { default: MapPassport }}
    {#key season.year}
      <MapPassport {log} {userId} {...season} hidden={busy} />
    {/key}
  {:catch}
    <!-- The map remains usable if the cover is unavailable offline. -->
  {/await}
{/if}
