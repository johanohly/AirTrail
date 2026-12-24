<script lang="ts">
  import NumberFlow from '@number-flow/svelte';
  import {
    ArrowLeft,
    CalendarDays,
    Compass,
    Flag,
    Fullscreen,
    MapPin,
    Moon,
    MoveHorizontal,
    Navigation,
    Route,
    Share,
    TowerControl,
  } from '@o7/icon/lucide';
  import { onMount } from 'svelte';
  import { online } from 'svelte/reactivity/window';
  import { prefersReducedMotion } from 'svelte/motion';
  import { MediaQuery, SvelteMap } from 'svelte/reactivity';
  import { writable } from 'svelte/store';
  import {
    Control,
    ControlButton,
    ControlGroup,
    NavigationControl,
  } from 'svelte-maplibre';

  import { buildYear, completedLog, totals, yearsIn } from '#lib/recap/data.ts';
  import { shareData } from '#lib/recap/map-data.ts';
  import {
    initMapPreferences,
    mapPreferences,
  } from '#lib/map/map-preferences.svelte.ts';
  import { hasClientPermission } from '#lib/authorization/permissions.ts';
  import PictureCard from './PictureCard.svelte';
  import ReplayPicture from './ReplayPicture.svelte';
  import { openOffline, pictureDefaults, whenIdle } from './picture';
  import YearSelect from './YearSelect.svelte';
  import { createReplay } from './replay.svelte';
  import {
    type Highlight,
    highlights,
    list,
    summary,
    tripCaption,
  } from './story';
  import Timeline from './Timeline.svelte';
  import type YearMap from './YearMap.svelte';
  import RouteMap from './RouteMap.svelte';

  import { page } from '$app/state';
  import { Button } from '#lib/components/ui/button/index.ts';
  import type { FlightScope } from '#lib/flight-scope.ts';
  import { trpc } from '#lib/trpc/index.ts';
  import { prepareFlightData } from '#lib/utils/index.ts';
  import {
    convertDistance,
    distanceUnitLabel,
    getPreferences,
  } from '#lib/utils/preferences/index.ts';

  const ICONS = {
    new: MapPin,
    longest: Route,
    stay: Moon,
    airport: TowerControl,
    month: CalendarDays,
    country: Flag,
    shortest: MoveHorizontal,
    furthest: Navigation,
    north: Compass,
  };

  const mine = writable<FlightScope>({ scope: 'mine' });
  const allowed = hasClientPermission(
    page.data.authorization,
    'flight.read.own',
  );
  const query = trpc.flight.list.query(mine, { enabled: allowed });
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
  const all = $derived(completedLog(flights, page.data.user?.id ?? '', now));
  const years = $derived(yearsIn(all));
  // Changing the year is a shallow navigation: the flights are all here, so it
  // needs no server and works offline.
  const url = $derived(page.shallow?.url ?? page.url);
  const requested = $derived(url.searchParams.get('year'));
  const label = $derived(
    requested && /^[1-9]\d{3}$/.test(requested)
      ? Number(requested)
      : (years[0] ?? now.getFullYear()),
  );
  const year = $derived(buildYear(all, label));
  const groupName = $derived.by(() => {
    if (!year?.groupedByMonth) return 'trip';
    const months = year.groups.map((t) => t.legs[0]!.month);
    return months.includes(null) || new Set(months).size < months.length
      ? 'group'
      : 'month';
  });
  const data = $derived(year && shareData(year, prefs));
  const geometry = $derived(data?.geometry);
  const share = $derived(url.searchParams.get('view') === 'share');
  const canMap = $derived(
    !!supported && online.current && !!year?.stops.length,
  );
  const unit = $derived(distanceUnitLabel(prefs));
  const distance = (km: number) =>
    `${Math.round(convertDistance(km, prefs)).toLocaleString()} ${unit}`;
  const rows = $derived(year ? highlights(year, distance) : []);
  const sofar = $derived(!!year && year.label === now.getFullYear());

  const still = $derived(prefersReducedMotion.current);
  const replay = createReplay(
    () => year,
    () => still,
  );
  let chosen = $state<Highlight['id'] | null>(null);
  const highlight = $derived(rows.find((r) => r.id === chosen) ?? null);
  const trip = $derived(
    year && replay.trip !== null ? (year.groups[replay.trip] ?? null) : null,
  );

  const reset = () => {
    replay.close();
    chosen = null;
  };
  $effect(() => {
    void [label, share];
    return reset;
  });
  const play = () => {
    chosen = null;
    replay.play();
  };
  const pick = (index: number) => {
    chosen = null;
    if (replay.trip === index && !replay.playing) replay.close();
    else replay.show(index);
  };
  const choose = (id: Highlight['id']) => {
    replay.close();
    chosen = chosen === id ? null : id;
  };

  // What is being talked about is in full colour. The rest of the year so far
  // stays on the map as a faint line.
  const scene = $derived.by(() => {
    if (!year || !geometry) return null;
    const ids = year.legs.map((l) => l.i);
    const { fresh, named } = geometry;
    if (highlight)
      return {
        lit: highlight.legs,
        quiet: ids.filter((i) => !highlight.legs.includes(i)),
        frame: highlight.legs,
        named: highlight.places,
        dotted: fresh.filter(
          (id) => highlight.id === 'new' || highlight.places.includes(id),
        ),
      };
    if (trip) {
      const start = trip.legs[0]!.i;
      const flown = year.legs.slice(start, replay.landed);
      const reached = year.stops
        .filter((s) => s.legs[0]!.i < replay.landed)
        .map((s) => s.id);
      const stops = flown.flatMap((l) => (l.to ? [l.to.id] : [])).reverse();
      const from = trip.legs[0]!.from;
      return {
        lit: flown.map((l) => l.i),
        quiet: ids.slice(0, start),
        frame: trip.legs.map((l) => l.i),
        named: [...new Set([...stops, ...(from ? [from.id] : [])])],
        dotted: fresh.filter((id) => reached.includes(id)),
      };
    }
    return { lit: ids, quiet: [], frame: ids, named, dotted: fresh };
  });
  const stats = $derived(
    year ? totals(year, prefs, trip ? replay.landed : undefined) : [],
  );
  const caption = $derived.by(() => {
    if (!year) return { title: '', detail: '' };
    const n = (count: number, one: string) =>
      `${count} ${one}${count === 1 ? '' : 's'}`;
    if (highlight)
      return {
        title: highlight.value,
        detail:
          highlight.id === 'new'
            ? highlight.label
            : `${highlight.label}, ${highlight.metric}`,
      };
    if (trip) {
      const first = year.fresh.filter((s) => trip.legs.includes(s.legs[0]!));
      return {
        title: tripCaption(trip),
        detail: [
          n(trip.legs.length, 'flight'),
          trip.nights ? n(trip.nights, 'night') : '',
          first.length
            ? first.length > 3
              ? `${first.length} new airports`
              : `${list(first.map((s) => s.city))} for the first time`
            : '',
        ]
          .filter(Boolean)
          .join(', '),
      };
    }
    return {
      title: 'Play the year',
      // The way home from last year's trip is on the timeline, but isn't one of
      // this year's trips.
      detail: `${year.trips.some((t) => t.homecoming) && !year.groupedByMonth ? n(year.legs.length, 'flight') : n(year.groups.length, groupName)} in ${Math.round(replay.length / 1000)} seconds${year.groups.length > 1 ? ', or pick one' : ''}`,
    };
  });

  const wide = new MediaQuery('(min-width: 900px)', true);
  const padding = $derived(
    wide.current
      ? { top: 64, right: 88, bottom: 168, left: 460 }
      : { top: 44, right: 44, bottom: 160, left: 44 },
  );
  // Where the pane and the timeline lie over the map.
  const covered = $derived(
    wide.current
      ? { top: 0, right: 0, bottom: 134, left: 396 }
      : { top: 0, right: 0, bottom: 126, left: 0 },
  );

  let yearMap = $state<YearMap>();
  const map = $derived(yearMap?.instance());
  const href = $derived(`?year=${label}&view=share`);
  const options = $derived(pictureDefaults(mapPreferences));
  const pictures = new SvelteMap<string, Blob>();
  // A flight edited in another tab can change the picture for the same year.
  const key = $derived(JSON.stringify([options, data]));
  const preview = $derived(pictures.get(key));
  const remember = (image: Blob) => pictures.set(key, image);
  let src = $state<string>();
  $effect(() => {
    if (!preview) {
      src = undefined;
      return;
    }
    const url = URL.createObjectURL(preview);
    src = url;
    return () => URL.revokeObjectURL(url);
  });

  let drawing = $state(false);
  let failed = $state<string>();
  const giveUp = () => {
    drawing = false;
    failed = key;
  };
  $effect(() => {
    const m = map;
    if (!m || share || !canMap || preview || replay.playing) return;
    void key;
    let cancel: (() => void) | undefined;
    const idle = () => {
      cancel ??= whenIdle(() => {
        if (m.loaded() && !m.isMoving()) drawing = true;
        else cancel = undefined;
      });
    };
    const stop = () => {
      cancel?.();
      cancel = undefined;
      drawing = false;
    };
    m.on('idle', idle);
    m.on('movestart', stop);
    m.triggerRepaint();
    return () => {
      m.off('idle', idle);
      m.off('movestart', stop);
      stop();
    };
  });

  $effect(() => {
    if (!map || !replay.finished) return;
    const listener = map.on('movestart', (event) => {
      // The replay itself flies back to the whole year.
      if (event.originalEvent) replay.close();
    });
    return () => listener.unsubscribe();
  });
</script>

<svelte:head><title>AirTrail · {year?.label ?? ''} recap</title></svelte:head>
<svelte:window
  onkeydown={(e) => {
    if (e.key === 'Escape' && !e.defaultPrevented && !share) reset();
  }}
/>

{#if year && share && data}
  {#if supported === undefined}
    <p role="status" class="p-6">Drawing your map</p>
  {:else if !canMap}
    <div class="grid justify-items-center gap-4 p-6">
      <h1>Share image</h1>
      {#if src}
        <img
          {src}
          class="max-h-[60dvh] rounded-lg"
          alt="Your {label} picture"
        />
        <Button href={src} download="AirTrail-{label}-post.png">
          Save image
        </Button>
      {:else}
        <p role="status">
          {!online.current
            ? 'Connect to the internet to draw your map.'
            : 'WebGL is needed to draw your map.'}
        </p>
      {/if}
      <Button
        variant="outline"
        href="?year={label}"
        data-sveltekit-preload-data="off"
        onclick={openOffline}
      >
        Back to your year
      </Button>
    </div>
  {:else}
    {#await import('./ShareImage.svelte')}
      <p role="status" class="p-6">Drawing your map</p>
    {:then module}
      {@const ShareImage = module.default}
      <ShareImage {data} {preview} onsavepreview={remember} />
    {:catch}
      <p role="alert" class="p-6">
        Could not load sharing. <a class="underline" href="?year={label}">
          Back to your year
        </a>
      </p>
    {/await}
  {/if}
{:else if year && scene && geometry && data}
  <div class="recap bg-background overflow-x-clip">
    <section class="stage" aria-label="{year.label} on the map">
      <div class="pane">
        <div class="head">
          <div class="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon-sm"
              href="/statistics"
              class="-ml-1.5"
              aria-label="Back to statistics"
            >
              <ArrowLeft />
            </Button>
            <span class="text-muted-foreground text-sm">Your year</span>
            {#if canMap}<Button
                variant="outline"
                size="sm"
                class="ml-auto"
                {href}
              >
                <Share size={16} /> Share
              </Button>{/if}
          </div>
          <h1 class="sr-only">{year.label} in flights</h1>
          <YearSelect {label} {years} />
          <p class="mt-3 text-sm leading-snug text-pretty">
            {summary(year)}{sofar ? ' So far.' : ''}
          </p>
        </div>

        <div class="body">
          <dl class="numbers">
            {#each stats as stat}
              <div>
                <dd><NumberFlow value={stat.value} /></dd>
                <dt>{stat.label}</dt>
              </div>
            {/each}
          </dl>
          <ul class="rows">
            {#each rows as row (row.id)}
              {@const Icon = ICONS[row.id]}
              <li>
                <Button
                  variant="ghost"
                  class="h-auto justify-start font-normal whitespace-normal"
                  aria-pressed={chosen === row.id}
                  onclick={() => choose(row.id)}
                >
                  <span class="icon text-muted-foreground" aria-hidden="true">
                    {#if row.id === 'new'}
                      <span class="new"></span>
                    {:else}
                      <Icon size={16} />
                    {/if}
                  </span>
                  <span class="min-w-0 flex-1">
                    <span class="text-muted-foreground block text-xs">
                      {row.label}
                    </span>
                    <span class="block text-sm font-medium text-pretty">
                      {row.value}
                    </span>
                  </span>
                  <span class="text-sm whitespace-nowrap tabular-nums">
                    {row.metric}
                  </span>
                </Button>
              </li>
            {/each}
          </ul>
          {#if year.stops.length}
            <PictureCard
              {label}
              {sofar}
              {src}
              {href}
              loading={supported !== false && online.current && failed !== key}
            />
          {/if}
        </div>
      </div>

      <div class="map">
        {#if canMap}
          <RouteMap
            bind:yearMap
            {geometry}
            flights={year.flights}
            {padding}
            {covered}
            glide={replay.move}
            {still}
            {...scene}
            flying={replay.flying}
          >
            {#if wide.current}
              <NavigationControl position="top-right" showCompass={false} />
              <Control position="top-right">
                <ControlGroup>
                  <ControlButton
                    title="Whole year"
                    onclick={() => {
                      reset();
                      yearMap?.refit();
                    }}
                  >
                    <Fullscreen size={20} />
                  </ControlButton>
                </ControlGroup>
              </Control>
            {/if}
          </RouteMap>
        {:else}
          <p
            role="status"
            class="text-muted-foreground flex h-full items-center justify-center px-6 pb-24 text-sm min-[900px]:pl-[416px]"
          >
            {#if !online.current}The map is offline.{:else if !year.stops.length}No
              airports logged.{:else}WebGL is needed to show the map.{/if}
          </p>
        {/if}
        <div class="time">
          <Timeline
            {year}
            {replay}
            lit={highlight?.legs ?? null}
            {...caption}
            reset={highlight || trip ? reset : undefined}
            {pick}
            {play}
          />
        </div>
        <div aria-live="polite">
          {#if replay.finished && year.stops.length}
            <ReplayPicture {label} {src} {href} close={replay.close} />
          {/if}
        </div>
      </div>
    </section>
    <section class="more" aria-label="Passport">
      {#key year.label}
        {#await import('#lib/recap/book/BookSection.svelte') then module}
          {@const BookSection = module.default}
          <BookSection {year} {prefs} {distance} soFar={sofar} />
        {:catch}
          <p role="status">Could not load the passport.</p>
        {/await}
      {/key}
    </section>
  </div>
  {#if drawing && !preview}
    <svelte:boundary onerror={giveUp}>
      {#await import('./Picture.svelte') then module}
        {@const Picture = module.default}
        <Picture {data} {...options} onready={remember} onerror={giveUp} />
      {/await}
    </svelte:boundary>
  {/if}
{:else}
  <section class="mx-auto max-w-lg p-6">
    <Button variant="ghost" href="/statistics"><ArrowLeft /> Statistics</Button>
    <h1 class="mt-6 text-sm">Your year</h1>
    <YearSelect
      {label}
      years={years.includes(label) ? years : [label, ...years]}
    />
    <p role="status" class="text-muted-foreground mt-3">
      {#if !allowed || $query.isError}Could not load your flights{:else if !$query.data && !online.current}Your
        flights are unavailable offline.{:else if !$query.data}Loading flights…{:else}No
        completed flights in {label}.{/if}
    </p>
  </section>
{/if}

<style>
  .more {
    width: min(100% - 32px, 1120px);
    margin: 0 auto;
    padding: 24px 0 48px;
  }
  .stage {
    display: flex;
    flex-direction: column;
    position: relative;
  }
  .pane {
    display: contents;
  }
  .head {
    order: 1;
    padding: 10px 16px 16px;
  }
  .map {
    order: 2;
    position: sticky;
    top: 0;
    z-index: 2;
    height: clamp(330px, 54dvh, 480px);
    background: var(--background);
  }
  @media (max-height: 520px) {
    .map {
      position: relative;
    }
  }
  .body {
    order: 3;
  }
  .time {
    position: absolute;
    inset: auto 8px 22px;
    z-index: 3;
  }
  .numbers {
    display: grid;
    grid-template-columns: 0.7fr 1fr 1fr;
    gap: 12px;
    padding: 16px;
    border-bottom: 1px solid color-mix(in oklab, var(--border) 80%, transparent);
  }
  dd {
    font-size: 24px;
    line-height: 1;
    font-weight: 600;
    letter-spacing: -0.02em;
    font-variant-numeric: tabular-nums;
  }
  dt {
    margin-top: 4px;
    font-size: 12px;
    color: var(--muted-foreground);
  }
  .numbers div {
    display: flex;
    flex-direction: column;
  }
  .rows {
    padding: 6px;
  }
  .rows :global(button) {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    width: 100%;
    padding: 9px 10px;
    border-radius: 8px;
    text-align: left;
    outline: none;
    transition: background-color 0.15s ease-out;
  }
  .rows :global(button > :last-child) {
    align-self: flex-end;
  }
  .icon {
    display: grid;
    place-items: center;
    flex: none;
    width: 16px;
    height: 16px;
    margin-top: 10px;
  }
  /* The same mark as on the map and the timeline. */
  .new {
    width: 11px;
    height: 11px;
    border-radius: 50%;
    background: rgb(16 185 129);
    border: 2px solid var(--background);
    box-shadow: 0 0 0 1px rgb(16 185 129);
  }
  .rows :global(button:hover) {
    background: color-mix(in oklab, var(--foreground) 5%, transparent);
  }
  .rows :global(button:focus-visible) {
    box-shadow: 0 0 0 2px var(--ring);
  }
  .rows :global(button[aria-pressed='true']) {
    background: color-mix(in oklab, var(--primary) 14%, transparent);
  }
  @media (min-width: 900px) {
    .stage {
      display: block;
      height: clamp(640px, 100dvh - 76px, 980px);
    }
    .map {
      position: absolute;
      inset: 0;
      height: auto;
    }
    .time {
      inset: auto 16px 28px 408px;
      max-width: 920px;
      margin-inline: auto;
    }
    .pane {
      display: flex;
      flex-direction: column;
      position: absolute;
      top: 12px;
      left: 12px;
      z-index: 4;
      width: 380px;
      max-height: calc(100% - 24px);
      overflow: auto;
      border-radius: 12px;
      background: rgb(250 250 250 / 0.82);
      backdrop-filter: blur(24px) saturate(180%);
      box-shadow:
        rgb(0 0 0 / 0.1) 0 4px 32px 0,
        rgb(0 0 0 / 0.06) 0 0 0 1px;
    }
    :global(.dark) .pane {
      background: rgb(19 19 22 / 0.82);
      box-shadow:
        rgb(0 0 0 / 0.4) 0 4px 32px 0,
        rgb(255 255 255 / 0.05) 0 0 0 1px;
    }
    .head {
      padding: 12px 16px 16px;
      border-bottom: 1px solid
        color-mix(in oklab, var(--border) 80%, transparent);
    }
  }
  @media (min-width: 900px) and (max-height: 790px) {
    .head {
      padding-block: 8px 10px;
    }
    .numbers {
      padding-block: 12px;
    }
    .rows :global(button) {
      padding-block: 6px;
    }
  }
</style>
