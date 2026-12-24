<script lang="ts">
  import { ArrowLeft, Download, Share } from '@o7/icon/lucide';
  import type { Map as MapLibreMap } from 'maplibre-gl';
  import { untrack } from 'svelte';

  import { page } from '$app/state';
  import { goto } from '$app/navigation';
  import { maplibregl } from '#lib/map/maplibre.ts';
  import type { ShareData } from '#lib/recap/map-data.ts';

  import { hasWater } from './paint';
  import { bigYear, type Card, type Look, LOOKS, W } from './share';
  import YearMap from './YearMap.svelte';

  import { Button } from '#lib/components/ui/button/index.ts';
  import * as Tabs from '#lib/components/ui/tabs/index.ts';

  let { data }: { data: ShareData } = $props();
  const geometry = $derived(data.geometry);

  // The map is laid out small and captured large, so its names stay readable
  // when the image is a few centimetres wide.
  const K = 2.7;
  const url = $derived(page.shallow?.url ?? page.url);
  const story = $derived(url.searchParams.get('size') === 'story');
  const H = $derived(story ? 1920 : 1350);
  let look = $state<Look>('blue');
  const ids = $derived(geometry.routes.map((_, i) => i));
  const stats = $derived(
    data.stats.map(({ value, label }): [string, string] => [
      value.toLocaleString(),
      label,
    ]),
  );
  // Room for the logo above and the year below.
  const inset = $derived({
    top: 64,
    right: 44,
    bottom: story ? 232 : 206,
    left: 44,
  });

  let view = $state<YearMap>();
  const map = $derived(view?.instance());
  let failed = $state(false);
  /** A new number starts over with a new map, and so with new tiles. */
  let attempt = $state(0);
  let blob = $state.raw<Blob>();
  let src = $state<string>();
  let message = $state('');

  // A blocked tile can still leave MapLibre idle with a blank canvas.
  let failedStyle = $state.raw<MapLibreMap>();
  const failedSources = new Set<string>();
  $effect(() => {
    const m = map;
    if (!m) return;
    failedSources.clear();
    const listener = m.on('error', (event) => {
      if (!m.getStyle()) failedStyle = m;
      if ('sourceId' in event && typeof event.sourceId === 'string')
        failedSources.add(event.sourceId);
    });
    return () => listener.unsubscribe();
  });

  const capture = (m: MapLibreMap, signal: AbortSignal) =>
    new Promise<HTMLCanvasElement>((resolve, reject) => {
      const cleanup = () => {
        m.off('idle', idle);
        m.off('render', render);
        signal.removeEventListener('abort', cancel);
      };
      const cancel = () => {
        cleanup();
        reject(signal.reason);
      };
      const render = () => {
        // A new size, or names that have just moved, starts another round.
        if (!view!.settled()) {
          m.on('idle', idle);
          return;
        }
        cleanup();
        try {
          const canvas = document.createElement('canvas');
          canvas.width = W;
          canvas.height = H;
          const c = canvas.getContext('2d')!;
          // Outside the globe MapLibre leaves the WebGL buffer transparent.
          c.fillStyle = LOOKS[look].water;
          c.fillRect(0, 0, W, H);
          c.drawImage(m.getCanvas(), 0, 0, W, H);
          resolve(canvas);
        } catch (error) {
          reject(error);
        }
      };
      // The WebGL buffer is readable only during render, after tiles and
      // label placement have settled. A colour or size change cancels both.
      const idle = () => {
        m.off('idle', idle);
        m.once('render', render);
        m.triggerRepaint();
      };
      signal.throwIfAborted();
      signal.addEventListener('abort', cancel);
      m.on('idle', idle);
      m.triggerRepaint();
    });

  const draw = async (m: MapLibreMap, signal: AbortSignal) => {
    await document.fonts.load('700 40px "Public Sans"');
    const canvas = await capture(m, signal);
    signal.throwIfAborted();
    const marks = view!.marks();
    const style = m.getStyle();
    const sources = Object.entries(style.sources).filter(
      ([id, s]) =>
        id !== 'airport-overlay' &&
        (s.type === 'vector' || s.type === 'raster'),
    );
    if (sources.some(([id]) => failedSources.has(id)))
      throw new Error('Missing basemap tiles');

    const control = new maplibregl.AttributionControl({
      compact: false,
      // The control only includes visible sources. Keep credits for relief
      // layers hidden by the two-tone treatment as well.
      customAttribution: sources.flatMap(
        ([id]) => m.getSource(id)?.attribution ?? [],
      ),
    });
    const credit =
      control.onAdd(m).textContent?.trim().replace(/\s+/g, ' ') ?? '';
    control.onRemove();
    const card: Card = {
      c: canvas.getContext('2d')!,
      H,
      colors: LOOKS[look],
      k: K,
      marks,
      year: String(data.label),
      stats,
      fresh: geometry.fresh.length,
      known: marks.known,
      credit,
      twoTone: hasWater(style.layers),
    };
    bigYear(card);
    return new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'));
  };

  $effect(() => {
    const m = map;
    if (!m || !view) return;
    void [look, H, data];
    blob = undefined;
    failed = failedStyle === m;
    if (failedStyle === m) return;
    message = '';
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    let disposed = false;
    let url: string | undefined;
    untrack(() => m.setPixelRatio(K));
    void draw(m, controller.signal)
      .then((next) => {
        if (disposed) return;
        if (!next) throw new Error('Empty image');
        blob = next;
        url = URL.createObjectURL(next);
        src = url;
      })
      .catch(() => {
        if (!disposed) failed = true;
      })
      .finally(() => clearTimeout(timeout));
    return () => {
      disposed = true;
      controller.abort();
      clearTimeout(timeout);
      if (url) URL.revokeObjectURL(url);
    };
  });

  const file = $derived(
    blob &&
      new File(
        [blob],
        `AirTrail-${data.label}-${story ? 'story' : 'post'}.png`,
        {
          type: 'image/png',
        },
      ),
  );
  const canShare = $derived(
    !!file && !!navigator.canShare?.({ files: [file] }),
  );
  const save = () => {
    if (!file) return;
    const a = document.createElement('a');
    a.download = file.name;
    a.href = src!;
    a.click();
    message = 'Image saved';
  };
  const send = async () => {
    try {
      await navigator.share({ files: [file!] });
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError'))
        message = 'Could not share. Save the image instead.';
    }
  };
</script>

<div class="page bg-background">
  <header class="flex h-14 flex-none items-center gap-1 px-2 sm:px-6">
    <Button
      variant="ghost"
      href="?year={data.label}"
      class="text-muted-foreground px-2.5"
      aria-label="Back to your year"
    >
      <ArrowLeft size={18} /><span class="max-sm:hidden">Your year</span>
    </Button>
    <span
      class="text-muted-foreground/60 text-sm max-sm:hidden"
      aria-hidden="true"
    >
      /
    </span>
    <h1 class="text-sm font-medium sm:pl-2.5">Share image</h1>
  </header>
  <div class="desk">
    <div class="frame bg-muted" class:story aria-busy={!blob && !failed}>
      {#if failed}
        <div role="alert" class="grid justify-items-center gap-4 p-6 text-sm">
          <p class="text-center">
            Could not capture this map. Check your connection or try a different
            basemap.
          </p>
          <Button variant="outline" size="sm" onclick={() => (attempt += 1)}>
            Try again
          </Button>
        </div>
      {:else if src}
        <img
          {src}
          class:old={!blob}
          data-ready={blob ? '' : undefined}
          alt="Map of {data.label}, {stats
            .map((pair) => pair.join(' '))
            .join(', ')}, {geometry.fresh.length} new airports"
        />
      {:else}
        <p class="text-muted-foreground text-sm" role="status">
          Drawing your map
        </p>
      {/if}
    </div>
    <div class="controls">
      <Tabs.Root
        value={story ? 'story' : 'post'}
        onValueChange={(v) =>
          goto(`?year=${data.label}&view=share&size=${v}`, {
            shallow: true,
            replace: true,
          })}
      >
        <Tabs.List class="w-full" aria-label="Size">
          <Tabs.Trigger value="post">Post</Tabs.Trigger>
          <Tabs.Trigger value="story">Story</Tabs.Trigger>
        </Tabs.List>
      </Tabs.Root>
      <Tabs.Root value={look} onValueChange={(v) => (look = v as Look)}>
        <Tabs.List class="w-full" aria-label="Colour">
          <Tabs.Trigger value="blue">Blue</Tabs.Trigger>
          <Tabs.Trigger value="light">Light</Tabs.Trigger>
          <Tabs.Trigger value="dark">Dark</Tabs.Trigger>
        </Tabs.List>
      </Tabs.Root>
      {#if canShare}
        <Button size="lg" class="w-full" disabled={!blob} onclick={send}>
          <Share size={16} /> Share image
        </Button>
      {/if}
      <Button
        size="lg"
        variant={canShare ? 'outline' : 'default'}
        class="w-full"
        disabled={!blob}
        onclick={save}
      >
        <Download size={16} /> Save image
      </Button>
      <p class="text-muted-foreground text-sm text-pretty">
        Shows your routes, new airports and totals. No names, dates or flight
        numbers.
      </p>
      <p class="text-sm" role="status">{message}</p>
    </div>
  </div>
</div>

<div
  class="studio"
  style:width="{W / K}px"
  style:height="{H / K}px"
  aria-hidden="true"
  inert
>
  {#key attempt}
    <YearMap
      bind:this={view}
      {geometry}
      lit={ids}
      frame={ids}
      named={geometry.named}
      dotted={geometry.fresh}
      padding={inset}
      covered={{ ...inset, top: 40, right: 8, left: 8 }}
      theme="light"
      paint={LOOKS[look]}
      still
    />
  {/key}
</div>

<style>
  .page {
    min-height: 100dvh;
    position: relative;
    z-index: 1;
    display: flex;
    flex-direction: column;
  }
  .studio {
    position: fixed;
    top: 0;
    left: 0;
    z-index: 0;
    opacity: 0;
    pointer-events: none;
  }
  .desk {
    flex: 1;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 24px 64px;
    padding: 8px 24px 32px;
  }
  .frame {
    display: grid;
    place-items: center;
    width: min(100%, 520px, calc((100dvh - 150px) * 0.8));
    min-width: 260px;
    aspect-ratio: 4 / 5;
    border-radius: 10px;
    overflow: hidden;
    box-shadow:
      0 0 0 1px rgb(127 127 127 / 0.2),
      0 18px 40px -12px rgb(0 0 0 / 0.35);
  }
  .frame.story {
    width: min(100%, 400px, calc((100dvh - 150px) * 0.5625));
    min-width: 230px;
    aspect-ratio: 9 / 16;
  }
  img {
    width: 100%;
    transition: opacity 0.2s ease-out;
  }
  img.old {
    opacity: 0.4;
  }
  .controls {
    width: min(100%, 320px);
    display: grid;
    gap: 12px;
  }
</style>
