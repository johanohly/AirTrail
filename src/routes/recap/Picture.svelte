<script lang="ts">
  import type { Map as MapLibreMap, StyleSpecification } from 'maplibre-gl';
  import { untrack } from 'svelte';

  import { appConfig } from '#lib/state.svelte.ts';
  import { getConfiguredAppMapStyleUrl } from '#lib/map/app-style.ts';
  import { maplibregl } from '#lib/map/maplibre.ts';
  import type { ShareData } from '#lib/recap/map-data.ts';

  import { hasWater, pictureStyle } from './paint';
  import { bigYear, type Card, type Look, LOOKS, W } from './share';
  import YearMap from './YearMap.svelte';

  import type { PictureMap } from './picture';

  let {
    data,
    projection,
    basemap,
    story = false,
    look = 'blue',
    onready,
    onerror,
  }: PictureMap & {
    data: ShareData;
    story?: boolean;
    look?: Look;
    onready: (image: Blob) => void;
    onerror: () => void;
  } = $props();
  const geometry = $derived(data.geometry);

  // The map is laid out small and captured large, so its names stay readable
  // when the image is a few centimetres wide.
  const K = 2.7;
  const H = $derived(story ? 1920 : 1350);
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

  // At the zoom of a picture, building the airport plans and street detail
  // would stall the main map for layers that can never be seen.
  let style = $state.raw<StyleSpecification>();
  $effect(() => {
    const controller = new AbortController();
    const url = getConfiguredAppMapStyleUrl(
      'light',
      appConfig.config?.map,
      basemap,
    );
    void fetch(url, { signal: controller.signal })
      .then((r) => {
        if (!r.ok) throw new Error('Missing map style');
        return r.json();
      })
      .then((next: StyleSpecification) => {
        if (controller.signal.aborted) return;
        style = pictureStyle(next);
      })
      .catch(() => {
        if (!controller.signal.aborted) onerror();
      });

    return () => {
      controller.abort();
    };
  });

  let view = $state<YearMap>();
  const map = $derived(view?.instance());
  // A blocked tile can still leave MapLibre idle with a blank canvas.
  const failedSources = new Set<string>();
  $effect(() => {
    const m = map;
    if (!m) return;
    failedSources.clear();
    const listener = m.on('error', (event) => {
      if (!m.getStyle()) onerror();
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
        (s.type === 'vector' || s.type === 'raster' || s.type === 'raster-dem'),
    );
    const shown = new Set(
      style.layers.flatMap((layer) => ('source' in layer ? layer.source : [])),
    );
    if (sources.some(([id]) => shown.has(id) && failedSources.has(id)))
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
    void [look, H, data];
    if (!m || !view) {
      const timeout = setTimeout(onerror, 15000);
      return () => clearTimeout(timeout);
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    let disposed = false;
    untrack(() => m.setPixelRatio(K));
    void draw(m, controller.signal)
      .then((next) => {
        if (disposed) return;
        if (!next) throw new Error('Empty image');
        onready(next);
      })
      .catch(() => {
        if (!disposed) onerror();
      })
      .finally(() => clearTimeout(timeout));
    return () => {
      disposed = true;
      controller.abort();
      clearTimeout(timeout);
    };
  });
</script>

<div
  class="studio"
  style:width="{W / K}px"
  style:height="{H / K}px"
  aria-hidden="true"
  inert
>
  {#if style}
    <YearMap
      pictureStyle={style}
      bind:this={view}
      {geometry}
      {projection}
      {basemap}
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
  {/if}
</div>

<style>
  .studio {
    position: fixed;
    top: 0;
    left: 0;
    z-index: 0;
    opacity: 0;
    pointer-events: none;
  }
</style>
