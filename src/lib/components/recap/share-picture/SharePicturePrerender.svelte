<script lang="ts">
  import type { Map as MapLibreMap } from 'maplibre-gl';

  import type { ShareData } from '#lib/recap/share-data.ts';

  import { type PictureMap, whenIdle } from './picture-options';

  let {
    map,
    data,
    options,
    onready,
    onerror,
  }: {
    map: MapLibreMap;
    data: ShareData;
    options: PictureMap;
    onready: (image: Blob) => void;
    onerror: () => void;
  } = $props();

  let visibility = $state<'visible' | 'hidden'>('visible');
  let SharePictureRenderer =
    $state.raw<typeof import('./SharePictureRenderer.svelte').default>();
  let drawing = $state(false);

  // The second map waits for the first one, and gives way when it moves. A
  // hidden tab doesn't render, so a picture started there would only time out.
  $effect(() => {
    if (visibility === 'hidden') return;
    const m = map;
    let cancel: (() => void) | undefined;
    const idle = () => {
      cancel ??= whenIdle(() => {
        if (!m.loaded() || m.isMoving()) {
          cancel = undefined;
          return;
        }
        drawing = true;
        import('./SharePictureRenderer.svelte').then((module) => {
          SharePictureRenderer = module.default;
        }, onerror);
      });
    };
    const stop = () => {
      cancel?.();
      cancel = undefined;
      drawing = false;
    };
    // Without a style the map never becomes idle.
    const fail = () => {
      if (!m.getStyle()) onerror();
    };
    m.on('idle', idle);
    m.on('movestart', stop);
    m.on('error', fail);
    m.triggerRepaint();
    return () => {
      m.off('idle', idle);
      m.off('movestart', stop);
      m.off('error', fail);
      stop();
    };
  });
</script>

<svelte:document bind:visibilityState={visibility} />

{#if drawing && SharePictureRenderer}
  <svelte:boundary {onerror}>
    <SharePictureRenderer {data} {...options} {onready} {onerror} />
  </svelte:boundary>
{/if}
