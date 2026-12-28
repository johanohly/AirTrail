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
  import { initMapPreferences } from '#lib/map/map-preferences.svelte.ts';
  import { buildYear, completedLog, yearsIn } from '#lib/recap/recap-year.ts';
  import { shareData, sharePaths } from '#lib/recap/share-data.ts';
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
  // The same tracks the recap map draws. The picture can show them or arcs.
  const trackQuery = trpc.flightTrack.list.query(
    toStore(() => scope),
    {
      enabled: allowed,
    },
  );
  const tracksById = $derived(
    new Map(($trackQuery.data ?? []).map((t) => [t.flightId, t.coordinates])),
  );
  // A picture drawn before the tracks arrive would only be drawn again.
  const tracksPending = $derived(
    $trackQuery.isPending && $trackQuery.fetchStatus === 'fetching',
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
  const base = $derived(year && shareData(year, prefs));
  // Tracks arriving later leave the map's geometry as it was.
  const data = $derived(
    year &&
      base && {
        ...base,
        paths: sharePaths(year, (id) => tracksById.get(id)),
      },
  );
  const share = $derived(recapUrl().searchParams.get('view') === 'share');
  const canMap = $derived(
    !!supported && !!online.current && !!year?.stops.length,
  );
  const previewCache = createPreviewCache(
    () => data,
    () => supported,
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
