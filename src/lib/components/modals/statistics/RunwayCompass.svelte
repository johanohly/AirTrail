<script lang="ts">
  import type { AirportUsageEntry } from '#lib/stats/airport-usage.ts';
  import {
    compassRunways,
    type CompassRunway,
  } from '#lib/stats/runway-compass.ts';

  let {
    entries,
    highlighted,
    onhover,
    onselect,
  }: {
    entries: AirportUsageEntry[];
    /** The key of the runway whose row is hovered or open. */
    highlighted?: string | null;
    /** Called with the key of the arrow under the pointer, or null. */
    onhover?: (key: string | null) => void;
    onselect?: (key: string) => void;
  } = $props();

  const RING = 74;
  const TIP = 64;
  const HEAD = -TIP + 10;
  const PARALLEL_GAP = 15;

  const runways = $derived(compassRunways(entries));
  /* A name without a heading, like "09L/27R", has no arrow to highlight. */
  const highlightedArrow = $derived(
    runways.find(({ key }) => key === highlighted)?.key,
  );
  const busiest = $derived(Math.max(...runways.map(({ count }) => count)));
  const headings = $derived([...new Set(runways.map((r) => r.heading))]);
  const description = $derived(
    `Runway directions: ${runways
      .map(({ label, count }) => `${label}, ${count}`)
      .join('; ')}`,
  );

  const placement = ({ heading, side }: CompassRunway) =>
    `rotate(${heading}) translate(${side * PARALLEL_GAP})`;

  /*
   * A pointer shortcut to the runway's row, which is the button that keyboards
   * and screen readers use.
   */
  const pointerShortcut = (key: string) => ({
    onpointerenter: () => onhover?.(key),
    onpointerleave: () => onhover?.(null),
    onclick: () => onselect?.(key),
  });

  const at = (heading: number, distance: number) => {
    const angle = (heading * Math.PI) / 180;
    return { x: Math.sin(angle) * distance, y: -Math.cos(angle) * distance };
  };
</script>

{#if runways.length > 0}
  <svg
    viewBox="-100 -100 200 200"
    class="mx-auto mb-2 block size-52"
    role="img"
    aria-label={description}
  >
    <circle r={RING} class="fill-muted/40 stroke-border" />
    {#each Array.from({ length: 36 }, (_, i) => i * 10) as tick (tick)}
      <line
        y1={-RING}
        y2={-RING + (tick % 90 ? 3 : 6)}
        transform="rotate({tick})"
        class="stroke-muted-foreground/50"
      />
    {/each}
    <!-- Thin arrows are hard to hit, so the pointer gets the full width between
         parallels. These areas overlap for close headings, so they all lie
         below the arrows. -->
    {#each runways as runway (runway.key)}
      <rect
        x={-PARALLEL_GAP / 2}
        y={-TIP}
        width={PARALLEL_GAP}
        height={TIP - 8}
        transform={placement(runway)}
        fill="none"
        pointer-events="all"
        aria-hidden="true"
        class={[onselect && 'cursor-pointer']}
        {...pointerShortcut(runway.key)}
      >
        <title>{runway.label}: {runway.count}</title>
      </rect>
    {/each}
    {#each runways as runway (runway.key)}
      {@const { key, label, count } = runway}
      {@const width = 2 + (count / busiest) * 5}
      <g
        transform={placement(runway)}
        class={[
          'transition-[color,opacity]',
          onselect && 'cursor-pointer',
          // The same green as a highlighted flight on the map.
          highlightedArrow === key ? 'text-emerald-500' : 'text-primary',
          highlightedArrow && highlightedArrow !== key && 'opacity-30',
        ]}
        {...pointerShortcut(key)}
      >
        <title>{label}: {count}</title>
        <!-- An arrow outlined in the background color, so close ones stay
             apart. -->
        <path
          d="M{-width / 2} -8V{HEAD}H-7L0 {-TIP}L7 {HEAD}H{width / 2}V-8Z"
          fill="currentColor"
          class="stroke-background"
        />
      </g>
    {/each}
    {#each headings as heading (heading)}
      {@const { x, y } = at(heading, RING + 13)}
      <text
        {x}
        {y}
        text-anchor="middle"
        dominant-baseline="central"
        class="fill-foreground text-[11px] font-semibold tabular-nums"
      >
        {String(heading / 10).padStart(2, '0')}
      </text>
    {/each}
    {#each [{ name: 'N', heading: 360 }, { name: 'E', heading: 90 }, { name: 'S', heading: 180 }, { name: 'W', heading: 270 }].filter(({ heading }) => !headings.some((h) => Math.abs(h - heading) < 20 || Math.abs(h - heading) > 340)) as { name, heading } (name)}
      {@const { x, y } = at(heading, RING + 13)}
      <text
        {x}
        {y}
        text-anchor="middle"
        dominant-baseline="central"
        class="fill-muted-foreground text-[10px]"
      >
        {name}
      </text>
    {/each}
  </svg>
{/if}
