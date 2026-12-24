<script lang="ts">
  import { Button } from '#lib/components/ui/button/index.ts';
  import type { YearMapData } from '#lib/recap/share-data.ts';

  import type { Viewport } from './camera';
  import type { Spot } from './map-layout.svelte';

  let {
    geometry,
    viewport,
    spots,
    still,
    focused = $bindable(null),
  }: {
    geometry: YearMapData;
    viewport: Viewport;
    spots: Map<number, Spot>;
    still: boolean;
    focused: number | null;
  } = $props();
  const { map, width, height, covered } = $derived(viewport);
  // One stop for the Tab key, then the arrow keys in the order of the year.
  let cursor = $state(0);
  $effect(() => {
    if (geometry) {
      cursor = 0;
    }
  });
  let keys = $state<HTMLElement>();
  const step = (e: KeyboardEvent) => {
    const last = geometry.stops.length - 1;
    const to = {
      ArrowRight: cursor + 1,
      ArrowDown: cursor + 1,
      ArrowLeft: cursor - 1,
      ArrowUp: cursor - 1,
      Home: 0,
      End: last,
    }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    cursor = Math.max(0, Math.min(last, to));
    keys?.querySelectorAll('button')[cursor]?.focus({ preventScroll: true });
  };
  const focusOn = (index: number) => {
    const stop = geometry.stops[index]!;
    cursor = index;
    focused = stop.id;
    const spot = spots.get(stop.id);
    const seen =
      spot &&
      spot.x > covered.left &&
      spot.x < width - covered.right &&
      spot.y > covered.top &&
      spot.y < height - covered.bottom;
    if (map && !seen)
      map.easeTo({
        center: [stop.lon, stop.lat],
        duration: still ? 0 : 400,
        essential: true,
      });
  };
</script>

<div
  bind:this={keys}
  class="pointer-events-none absolute inset-0 z-2 overflow-hidden"
  role="group"
  aria-label="Airports on the map"
>
  {#each geometry.stops as s, i (s.id)}
    {@const spot = focused === s.id ? spots.get(s.id) : undefined}
    <Button
      variant="ghost"
      class="key recap-airport p-0"
      tabindex={i === cursor ? 0 : -1}
      aria-label="{s.city} {s.code}, {s.countryName}{s.first
        ? ', new'
        : ''}, {s.uses === 1 ? '1 flight' : `${s.uses} flights`}"
      style="translate:{spot?.x ?? 0}px {spot?.y ?? 0}px"
      onfocus={() => focusOn(i)}
      onblur={() => {
        focused = null;
      }}
      onkeydown={step}
    ></Button>
  {/each}
</div>

<style>
  :global(.key.recap-airport) {
    position: absolute;
    top: 0;
    left: 0;
    width: 22px;
    height: 22px;
    margin: -11px;
    border-radius: 50%;
    outline: none;
  }
  :global(.key.recap-airport:focus-visible) {
    box-shadow:
      0 0 0 2px var(--background),
      0 0 0 4px var(--foreground);
  }
</style>
