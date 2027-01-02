<script lang="ts">
  import type { Map as MapLibreMap, StyleSpecification } from 'maplibre-gl';
  import { untrack } from 'svelte';

  import { getConfiguredAppMapStyleUrl } from '#lib/map/app-style.ts';
  import { maplibregl } from '#lib/map/maplibre.ts';
  import type { ShareData } from '#lib/recap/share-data.ts';
  import { appConfig } from '#lib/state.svelte.ts';

  import SharePictureMap from './SharePictureMap.svelte';
  import { hasWater, pictureStyle } from './basemap-colors';
  import {
    drawSharePicture,
    type PictureDrawing,
    type Look,
    LOOKS,
    PICTURE_WIDTH,
  } from './draw-share-picture';
  import type { PictureMap } from './picture-options';

  let {
    data,
    projection,
    basemap,
    routeDisplay,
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
  const PIXEL_RATIO = 2.7;
  const height = $derived(story ? 1920 : 1350);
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

  let view = $state<SharePictureMap>();
  const map = $derived(view?.instance());
  // A blocked tile can still leave MapLibre idle with a blank canvas.
  const failedSources = new Set<string>();
  $effect(() => {
    const currentMap = map;
    if (!currentMap) return;
    failedSources.clear();
    const listener = currentMap.on('error', (event) => {
      if (!currentMap.getStyle()) onerror();
      if ('sourceId' in event && typeof event.sourceId === 'string')
        failedSources.add(event.sourceId);
    });
    return () => listener.unsubscribe();
  });

  const capture = (currentMap: MapLibreMap, signal: AbortSignal) =>
    new Promise<HTMLCanvasElement>((resolve, reject) => {
      const cleanup = () => {
        currentMap.off('idle', idle);
        currentMap.off('render', render);
        signal.removeEventListener('abort', cancel);
      };
      const cancel = () => {
        cleanup();
        reject(signal.reason);
      };
      const render = () => {
        // A new size, or names that have just moved, starts another round.
        if (!view!.settled()) {
          currentMap.on('idle', idle);
          return;
        }
        cleanup();
        try {
          const canvas = document.createElement('canvas');
          canvas.width = PICTURE_WIDTH;
          canvas.height = height;
          const context = canvas.getContext('2d')!;
          // Outside the globe MapLibre leaves the WebGL buffer transparent.
          context.fillStyle = LOOKS[look].water;
          context.fillRect(0, 0, PICTURE_WIDTH, height);
          context.drawImage(
            currentMap.getCanvas(),
            0,
            0,
            PICTURE_WIDTH,
            height,
          );
          resolve(canvas);
        } catch (error) {
          reject(error);
        }
      };
      // The WebGL buffer is readable only during render, after tiles and
      // label placement have settled. A colour or size change cancels both.
      const idle = () => {
        currentMap.off('idle', idle);
        currentMap.once('render', render);
        currentMap.triggerRepaint();
      };
      signal.throwIfAborted();
      signal.addEventListener('abort', cancel);
      currentMap.on('idle', idle);
      currentMap.triggerRepaint();
    });

  const mapCredits = (currentMap: MapLibreMap, style: StyleSpecification) => {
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
        ([id]) => currentMap.getSource(id)?.attribution ?? [],
      ),
    });
    const credit =
      control.onAdd(currentMap).textContent?.trim().replace(/\s+/g, ' ') ?? '';
    control.onRemove();
    return credit;
  };
  const capturePicture = async (
    currentMap: MapLibreMap,
    signal: AbortSignal,
  ) => {
    await document.fonts.load('700 40px "Public Sans"');
    const canvas = await capture(currentMap, signal);
    signal.throwIfAborted();
    const marks = view!.marks();
    const style = currentMap.getStyle();
    const credit = mapCredits(currentMap, style);
    const card: PictureDrawing = {
      context: canvas.getContext('2d')!,
      height,
      colors: LOOKS[look],
      scale: PIXEL_RATIO,
      marks,
      year: String(data.label),
      stats,
      fresh: geometry.fresh.length,
      known: marks.known,
      credit,
      twoTone: hasWater(style.layers),
    };
    drawSharePicture(card);
    return new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'));
  };

  $effect(() => {
    const currentMap = map;
    void [look, height, data];
    if (!currentMap || !view) {
      const timeout = setTimeout(onerror, 15000);
      return () => clearTimeout(timeout);
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    let disposed = false;
    untrack(() => currentMap.setPixelRatio(PIXEL_RATIO));
    void capturePicture(currentMap, controller.signal)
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
  style:width="{PICTURE_WIDTH / PIXEL_RATIO}px"
  style:height="{height / PIXEL_RATIO}px"
  aria-hidden="true"
  inert
>
  {#if style}
    <SharePictureMap
      {style}
      bind:this={view}
      {geometry}
      paths={data.paths}
      {projection}
      {basemap}
      {routeDisplay}
      padding={inset}
      paint={LOOKS[look]}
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
