<script lang="ts">
  import { Flight } from '@o7/icon/material/solid';

  import { LABEL_HEIGHT } from './label-placement';
  import type { MapLayout } from './map-layout.svelte';

  let {
    layout,
    dotted,
    plane,
  }: {
    layout: MapLayout;
    dotted: number[];
    plane: ReturnType<MapLayout['plane']>;
  } = $props();
  const { dots, labels, active } = $derived(layout);
</script>

<div
  class="pointer-events-none absolute inset-0 z-2 overflow-hidden"
  aria-hidden="true"
>
  {#each dots as d (d.key)}
    <span class="dot" style:translate="{d.x}px {d.y}px"></span>
  {/each}
  {#each labels as l (l.key)}
    <span
      class="name bg-background/95 dark:bg-dark-2/95"
      class:fresh={dotted.includes(l.key)}
      class:active={l.key === active}
      data-name={l.key}
      style:translate="{l.left}px {l.top}px"
      style:width="{l.width}px"
      style:height="{LABEL_HEIGHT}px"
    >
      {l.text}
    </span>
  {/each}
  {#if plane}
    <span
      class="plane"
      style:translate="{plane.x}px {plane.y}px"
      style:rotate="{plane.angle + 90}deg"
    >
      <Flight size={24} />
    </span>
  {/if}
</div>

<style>
  .dot,
  .name,
  .plane {
    position: absolute;
    top: 0;
    left: 0;
  }
  .dot {
    width: 11px;
    height: 11px;
    margin: -5.5px;
    border-radius: 50%;
    background: rgb(16 185 129);
    border: 2px solid var(--background);
    box-shadow: 0 0 0 1px rgb(16 185 129);
    animation: land 0.45s cubic-bezier(0.2, 1.4, 0.4, 1);
  }
  .name {
    display: grid;
    place-items: center;
    border-radius: 6px;
    font:
      500 11.5px/1 'Public Sans',
      sans-serif;
    white-space: nowrap;
    color: var(--muted-foreground);
    box-shadow: 0 0 0 1px var(--border);
    animation: appear 0.25s ease-out;
  }
  .name.fresh {
    color: var(--foreground);
    font-weight: 600;
  }
  .name.active {
    z-index: 1;
    color: var(--background);
    background: var(--foreground);
    box-shadow: none;
    font-weight: 600;
    animation: none;
  }
  .plane {
    margin: -12px;
    color: var(--foreground);
    filter: drop-shadow(0 0 2px var(--background))
      drop-shadow(0 0 2px var(--background));
  }
  @keyframes land {
    from {
      scale: 0;
    }
  }
  @keyframes appear {
    from {
      opacity: 0;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .dot,
    .name {
      animation: none;
    }
  }
</style>
