<script lang="ts">
  import { ArrowLeft, Fullscreen, Share } from '@o7/icon/lucide';
  import {
    Control,
    ControlButton,
    ControlGroup,
    NavigationControl,
  } from 'svelte-maplibre';
  import { prefersReducedMotion } from 'svelte/motion';
  import { MediaQuery } from 'svelte/reactivity';
  import { online } from 'svelte/reactivity/window';

  import RecapMap from '#lib/components/recap/map/RecapMap.svelte';
  import { recapScene } from '#lib/components/recap/map/recap-scene.ts';
  import {
    recapName,
    recapPerson,
    recapQuery,
    whose,
  } from '#lib/components/recap/recap-url.ts';
  import ReplayFinishedPicture from '#lib/components/recap/replay/ReplayFinishedPicture.svelte';
  import ReplayTimeline from '#lib/components/recap/replay/ReplayTimeline.svelte';
  import { createReplay } from '#lib/components/recap/replay/replay.svelte.ts';
  import SharePictureCard from '#lib/components/recap/share-picture/SharePictureCard.svelte';
  import SharePicturePrerender from '#lib/components/recap/share-picture/SharePicturePrerender.svelte';
  import type { PreviewCache } from '#lib/components/recap/share-picture/preview-cache.svelte.ts';
  import { Button } from '#lib/components/ui/button/index.ts';
  import { summary, replayCaption } from '#lib/recap/captions.ts';
  import { highlights, type Highlight } from '#lib/recap/highlights.ts';
  import type { ShareData } from '#lib/recap/share-data.ts';
  import { totals } from '#lib/recap/totals.ts';
  import type { RecapYear } from '#lib/recap/types.ts';
  import {
    convertDistance,
    distanceUnitLabel,
  } from '#lib/utils/preferences/index.ts';
  import type { Preferences } from '#lib/zod/user.ts';

  import PersonSelect from './PersonSelect.svelte';
  import RecapHighlights from './RecapHighlights.svelte';
  import YearSelect from './YearSelect.svelte';

  let {
    year,
    years,
    prefs,
    canMap,
    previewCache,
    data,
    sofar,
  }: {
    year: RecapYear;
    years: number[];
    prefs: Preferences;
    canMap: boolean;
    previewCache: PreviewCache;
    data: ShareData;
    sofar: boolean;
  } = $props();
  const label = $derived(year.label);
  const personId = $derived(recapPerson()?.id);
  const geometry = $derived(data.geometry);
  const unit = $derived(distanceUnitLabel(prefs));
  const distance = (km: number) =>
    `${Math.round(convertDistance(km, prefs)).toLocaleString()} ${unit}`;
  const rows = $derived(highlights(year, distance));
  const still = $derived(prefersReducedMotion.current);
  const replay = createReplay(
    () => year,
    () => still,
  );
  let chosen = $state<Highlight['id'] | null>(null);
  const highlight = $derived(rows.find((r) => r.id === chosen) ?? null);
  const trip = $derived(
    replay.trip !== null ? (year.groups[replay.trip] ?? null) : null,
  );

  const reset = () => {
    replay.close();
    chosen = null;
  };
  $effect(() => {
    void [label, personId];
    return reset;
  });
  let timeline = $state<HTMLElement>();
  const dismiss = () => {
    replay.close();
    timeline?.querySelector('button')?.focus({ preventScroll: true });
  };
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

  const scene = $derived(
    recapScene(year, geometry, highlight, trip, replay.landed),
  );
  const stats = $derived(totals(year, prefs, trip ? replay.landed : undefined));
  const caption = $derived(replayCaption(year, highlight, trip, replay.length));
  const src = $derived(previewCache.src);
  const loading = $derived(previewCache.loading);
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

  let yearMap = $state<RecapMap>();
  const map = $derived(yearMap?.instance());
  const href = $derived(recapQuery(label, { view: 'share' }));
  $effect(() => {
    if (!map || !replay.finished) return;
    const listener = map.on('movestart', (event) => {
      // The replay itself flies back to the whole year.
      if (event.originalEvent) replay.close();
    });
    return () => listener.unsubscribe();
  });
</script>

<svelte:window
  onkeydown={(e) => {
    if (e.key === 'Escape' && !e.defaultPrevented) reset();
  }}
/>

<div class="bg-background overflow-x-clip">
  <section class="stage" aria-label="{year.label} on the map">
    <div class="pane">
      <div class="head">
        <div class="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon-sm"
            href="/statistics"
            class="-ml-1.5 shrink-0"
            aria-label="Back to statistics"
          >
            <ArrowLeft />
          </Button>
          <span class="text-muted-foreground truncate text-sm">
            {whose()} year
          </span>
          {#if canMap}<Button
              variant="outline"
              size="sm"
              class="ml-auto shrink-0"
              {href}
            >
              <Share size={16} /> Share
            </Button>{/if}
        </div>
        <h1 class="sr-only">{year.label} in flights</h1>
        <div class="mt-3 flex items-center gap-4">
          <YearSelect {label} {years} />
          <PersonSelect {label} />
        </div>
        <p class="mt-3 text-sm leading-snug text-pretty">
          {summary(year, recapName())}{sofar ? ' So far.' : ''}
        </p>
      </div>

      <div class="body">
        <RecapHighlights {stats} {rows} {chosen} {choose} />
        {#if year.stops.length}
          <SharePictureCard {label} {sofar} {src} {href} {loading} />
        {/if}
      </div>
    </div>

    <div class="map">
      {#if canMap}
        <RecapMap
          bind:this={yearMap}
          {geometry}
          flights={year.flights}
          {padding}
          {covered}
          glide={replay.move}
          {still}
          {scene}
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
        </RecapMap>
      {:else}
        <p
          role="status"
          class="text-muted-foreground flex h-full items-center justify-center px-6 pb-24 text-sm min-[900px]:pl-[416px]"
        >
          {#if !online.current}The map is offline.{:else if !year.stops.length}No
            airports logged.{:else}WebGL is needed to show the map.{/if}
        </p>
      {/if}
      <div class="time" bind:this={timeline}>
        <ReplayTimeline
          {year}
          {replay}
          lit={highlight?.legs ?? null}
          {...caption}
          reset={highlight || trip ? reset : undefined}
          {pick}
          {play}
        />
      </div>
      {#if year.stops.length}
        <ReplayFinishedPicture
          finished={replay.finished}
          {label}
          {src}
          {loading}
          {href}
          close={dismiss}
        />
      {/if}
    </div>
  </section>
  <section class="more" aria-label="Passport">
    {#key `${personId} ${label}`}
      {#await import('#lib/components/recap/passport/PassportSection.svelte') then module}
        {@const PassportSection = module.default}
        <PassportSection {year} {prefs} {distance} soFar={sofar} />
      {:catch}
        <p role="status">Could not load the passport.</p>
      {/await}
    {/key}
  </section>
</div>
{#if map && canMap && !previewCache.tracksPending && !previewCache.image && !previewCache.failed && !replay.playing}
  {#key previewCache.key}
    <SharePicturePrerender
      {map}
      {data}
      options={previewCache.options}
      onready={previewCache.remember}
      onerror={previewCache.fail}
    />
  {/key}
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
  }
</style>
