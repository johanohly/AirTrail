<script lang="ts">
  import NumberFlow from '@number-flow/svelte';
  import {
    CalendarDays,
    Compass,
    Flag,
    MapPin,
    Moon,
    MoveHorizontal,
    Navigation,
    Route,
    TowerControl,
  } from '@o7/icon/lucide';

  import { Button } from '#lib/components/ui/button/index.ts';
  import type { Highlight } from '#lib/recap/highlights.ts';
  import type { totals } from '#lib/recap/totals.ts';

  let {
    stats,
    rows,
    chosen,
    choose,
  }: {
    stats: ReturnType<typeof totals>;
    rows: Highlight[];
    chosen: Highlight['id'] | null;
    choose: (id: Highlight['id']) => void;
  } = $props();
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
</script>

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

<style>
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
  @media (min-width: 900px) and (max-height: 790px) {
    .numbers {
      padding-block: 12px;
    }
    .rows :global(button) {
      padding-block: 6px;
    }
  }
</style>
