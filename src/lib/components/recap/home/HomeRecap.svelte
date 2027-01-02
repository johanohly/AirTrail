<script lang="ts">
  import { untrack } from 'svelte';

  import { completedLog } from '#lib/recap/recap-year.ts';
  import { recapSeason } from '#lib/recap/season.ts';
  import { mapDetailsState, openModalsState } from '#lib/state.svelte.ts';
  import { trpc } from '#lib/trpc/index.ts';
  import type { FlightData } from '#lib/utils/data/data.ts';

  import { recordStamps } from './save-confirmation.svelte';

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
  // The map takes the time again whenever a view opens. Working out what has
  // landed is slow for a long log, so do it only for new flights or a visit.
  let visit = $state(0);
  let checked = 0;
  const log = $derived.by(() => {
    void visit;
    const checkedAt = untrack(() => now);
    checked = +checkedAt;
    return completedLog(flights, userId, checkedAt);
  });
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
    const timer = setTimeout(() => {
      if (+now - checked >= 60_000) visit += 1;
      void recordStamps(userId, log, false);
    }, 1100);
    return () => clearTimeout(timer);
  });
</script>

{#if season && $account.data && $account.data.dismissedYear !== season.year && log.some((f) => f.date!.getFullYear() === season.year)}
  {#await import('./HomePassport.svelte') then { default: HomePassport }}
    {#key season.year}
      <HomePassport {log} {userId} {...season} hidden={busy} />
    {/key}
  {:catch}
    <!-- The map remains usable if the cover is unavailable offline. -->
  {/await}
{/if}
