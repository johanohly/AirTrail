<script lang="ts">
  import AirportPopup from '#lib/components/map/AirportPopup.svelte';
  import type { MapHover } from '#lib/components/map/AirportsArcsLayer.svelte';
  import ArcPopup from '#lib/components/map/ArcPopup.svelte';

  const { hover, host }: { hover: MapHover; host: HTMLElement } = $props();

  const EDGE = 8;
  const OFFSET = 18;

  let width = $state(0);
  let height = $state(0);
  let screenWidth = $state(0);
  let screenHeight = $state(0);

  // Beside the pointer where there is room, and always whole on the screen.
  const place = (pointer: number, size: number, screen: number) => {
    const after = pointer + OFFSET;
    const before = pointer - OFFSET - size;
    const free =
      after + size + EDGE > screen && before >= EDGE ? before : after;
    return Math.max(EDGE, Math.min(free, screen - size - EDGE));
  };
  const spot = $derived.by(() => {
    const box = host.getBoundingClientRect();
    return {
      left: place(box.left + hover.x, width, screenWidth),
      top: place(box.top + hover.y, height, screenHeight),
    };
  });

  // The map clips what it contains, and the panes lie over it.
  const toBody = (node: HTMLElement) => {
    document.body.append(node);
    return () => node.remove();
  };
</script>

<svelte:window bind:innerWidth={screenWidth} bind:innerHeight={screenHeight} />

<div
  {@attach toBody}
  bind:offsetWidth={width}
  bind:offsetHeight={height}
  data-hover-card
  class="bg-popover dark:bg-dark-2 text-popover-foreground pointer-events-none fixed top-0 left-0 z-50 max-h-[calc(100dvh-1rem)] max-w-[calc(100vw-1rem)] overflow-hidden rounded-lg shadow-2xl ring-1 ring-black/5 dark:ring-white/10"
  style:translate="{spot.left}px {spot.top}px"
  style:visibility={height ? 'visible' : 'hidden'}
>
  {#if 'country' in hover.data}
    <AirportPopup data={hover.data} clickable={false} />
  {:else}
    <ArcPopup data={hover.data} clickable={false} />
  {/if}
</div>
