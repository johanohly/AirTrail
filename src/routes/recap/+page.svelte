<script lang="ts">
  import { onMount } from 'svelte';
  import { online } from 'svelte/reactivity/window';
  import { toStore } from 'svelte/store';

  import { hasClientPermission } from '#lib/authorization/permissions.ts';
  import RecapOverview from '#lib/components/recap/overview/RecapOverview.svelte';
  import RecapUnavailable from '#lib/components/recap/overview/RecapUnavailable.svelte';
  import {
    recapPerson,
    recapQuery,
    recapScope,
    recapUrl,
    selectedYear,
    whose,
  } from '#lib/components/recap/recap-url.ts';
  import SharePictureFallback from '#lib/components/recap/share-picture/SharePictureFallback.svelte';
  import { createPreviewCache } from '#lib/components/recap/share-picture/preview-cache.svelte.ts';
  import {
    initMapPreferences,
    mapPreferences,
  } from '#lib/map/map-preferences.svelte.ts';
  import { mapData } from '#lib/recap/map-data.ts';
  import { buildYear, completedLog, yearsIn } from '#lib/recap/recap-year.ts';
  import { shareData } from '#lib/recap/share-data.ts';
  import { trpc } from '#lib/trpc/index.ts';
  import { prepareFlightData } from '#lib/utils/index.ts';
  import { getPreferences } from '#lib/utils/preferences/index.ts';
  import { page } from '$app/state';

  const person = $derived(recapPerson());
  const scope = $derived(recapScope(person));
  const allowed = hasClientPermission(
    page.data.authorization,
    'flight.read.own',
  );
  const query = trpc.flight.list.query(
    toStore(() => scope),
    // Everyone opened here stays available offline.
    { enabled: allowed, gcTime: Infinity },
  );
  const trackQuery = trpc.flightTrack.list.query(
    toStore(() => scope),
    { enabled: allowed, gcTime: Infinity },
  );
  const tracks = $derived($trackQuery.data);
  const tracksById = $derived(
    new Map(tracks?.map((t) => [t.flightId, t.coordinates])),
  );
  // A picture drawn before the tracks arrive would only be drawn again. Once
  // loading them has failed, the picture goes ahead with arcs.
  const tracksPending = $derived(
    mapPreferences.routeDisplay === 'tracks' &&
      $trackQuery.fetchStatus === 'fetching' &&
      !$trackQuery.isFetched &&
      !$trackQuery.failureCount,
  );
  const prefs = $derived(getPreferences(page.data.user));
  const now = new Date();
  let supported = $state<boolean>();
  onMount(() => {
    initMapPreferences();
    const gl = document.createElement('canvas').getContext('webgl2');
    supported = !!gl;
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  });
  const flights = $derived(prepareFlightData($query.data ?? []));
  const all = $derived(completedLog(flights, person?.id ?? '', now));
  const years = $derived(yearsIn(all));

  const label = $derived(selectedYear(years[0] ?? now.getFullYear()));
  const year = $derived(buildYear(all, label));
  // On its own, so the map doesn't start over when the tracks arrive.
  const geometry = $derived(year && mapData(year));
  const data = $derived(
    year &&
      geometry &&
      shareData(year, geometry, prefs, (id) => tracksById.get(id)),
  );
  const share = $derived(recapUrl().searchParams.get('view') === 'share');
  const canMap = $derived(
    !!supported && !!online.current && !!year?.stops.length,
  );
  const previewCache = createPreviewCache(
    () => data,
    () => supported,
    () => tracksPending,
  );
</script>

<svelte:head><title>AirTrail · {year?.label ?? ''} recap</title></svelte:head>

{#if !year || !data}
  <RecapUnavailable
    {label}
    {years}
    failed={!allowed || $query.isError}
    loading={!$query.data}
  />
{:else if !share}
  <RecapOverview
    {year}
    {years}
    {prefs}
    {data}
    {previewCache}
    {canMap}
    sofar={year.label === now.getFullYear()}
  />
{:else if supported === undefined || tracksPending}
  <p role="status" class="p-6">Drawing {whose('your')} map</p>
{:else if !canMap}
  <SharePictureFallback {label} src={previewCache.src} />
{:else}
  {#await import('#lib/components/recap/share-picture/SharePictureView.svelte')}
    <p role="status" class="p-6">Drawing {whose('your')} map</p>
  {:then module}
    {@const SharePictureView = module.default}
    <SharePictureView
      {data}
      preview={previewCache.image}
      onsavepreview={previewCache.remember}
    />
  {:catch}
    <p role="alert" class="p-6">
      Could not load sharing. <a class="underline" href={recapQuery(label)}>
        Back to {whose('your')} year
      </a>
    </p>
  {/await}
{/if}
