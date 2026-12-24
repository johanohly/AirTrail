<script lang="ts">
  import { Pause, PlayArrow } from '@o7/icon/material/solid';
  import { getDaysInYear } from 'date-fns';

  import { Button } from '#lib/components/ui/button/index.ts';
  import { tripCaption } from '#lib/recap/captions.ts';
  import { MONTHS } from '#lib/recap/recap-year.ts';
  import type { RecapYear } from '#lib/recap/types.ts';

  import type { Replay } from './replay.svelte';

  const {
    year,
    replay,
    lit,
    title,
    detail,
    reset,
    pick,
    play,
  }: {
    year: RecapYear;
    replay: Replay;
    /** Flights of the chosen highlight, null when none is chosen. */
    lit: number[] | null;
    title: string;
    detail: string;
    /** Back to the whole year; unset when it is already shown. */
    reset?: () => void;
    pick: (trip: number) => void;
    play: () => void;
  } = $props();

  const days = $derived(getDaysInYear(new Date(year.label, 0)));
  const approximate = $derived(year.legs.some((l) => l.dayOfYear === null));
  const firsts = $derived(new Set(year.fresh.map((s) => s.legs[0]!.i)));
  const positions = $derived.by(() => {
    if (approximate)
      return year.legs.map((_, i) => (100 * (i + 0.5)) / year.legs.length);
    const ordered = year.groups.every(
      (trip, i) =>
        !i ||
        trip.legs[0]!.dayOfYear! > year.groups[i - 1]!.legs.at(-1)!.dayOfYear!,
    );
    // Keep distinct hit targets when several trips share a day.
    const spread = ordered ? 0 : 2;
    let previous = -1;
    return year.legs.map((l) => {
      const day = Math.max(previous, l.dayOfYear!);
      previous = day;
      return (
        (((day + 0.5) * 100) / days +
          ((l.i + 0.5) * spread) / year.legs.length) /
        (1 + spread / 100)
      );
    });
  });
  const trips = $derived.by(() => {
    const spans = year.groups.map((trip) => ({
      trip,
      from: positions[trip.legs[0]!.i]!,
      to: positions[trip.legs.at(-1)!.i]!,
    }));
    // Each trip can be pressed up to halfway to its neighbours.
    return spans.map((s, i) => {
      const before = spans[i - 1];
      const after = spans[i + 1];
      const left = before ? (before.to + s.from) / 2 : 0;
      const right = after ? (s.to + after.from) / 2 : 100;
      return { ...s, left, right };
    });
  });

  const head = $derived.by(() => {
    if (replay.trip === null) return null;
    const next = year.legs[replay.landed];
    const last = year.legs[replay.landed - 1];
    if (replay.flying && next)
      return Math.min(
        100,
        positions[next.i]! +
          (approximate
            ? 0
            : (replay.flying.t * ((next.minutes ?? 0) / 1440) * 100) / days),
      );
    return positions[(last ?? next!).i]!;
  });
</script>

<div class="glass-pane rounded-xl px-3 pt-2.5 pb-2 sm:px-4 sm:pt-3">
  <div class="flex items-center gap-3">
    <Button
      size="icon"
      class="shrink-0 rounded-full"
      aria-label={replay.playing ? 'Pause' : 'Play the year'}
      onclick={() => (replay.playing ? replay.pause() : play())}
    >
      {#if replay.playing}
        <Pause size={22} />
      {:else}
        <PlayArrow size={24} />
      {/if}
    </Button>
    <div class="min-w-0 flex-1" aria-live="polite">
      <p class="truncate text-sm leading-tight font-medium">{title}</p>
      <p class="text-muted-foreground mt-0.5 truncate text-xs">{detail}</p>
    </div>
    {#if reset}
      <Button variant="ghost" size="sm" class="-mr-1" onclick={reset}>
        Whole year
      </Button>
    {/if}
  </div>

  <div class="line" class:dense={year.legs.length > 24}>
    {#if !approximate}
      {#each MONTHS as month, i (month)}
        <span
          class="tick text-muted-foreground"
          style:left="{(i / 12) * 100}%"
          aria-hidden="true"
        >
          <span class="hidden sm:inline">{month.slice(0, 3)}</span>
          <span class="sm:hidden">{month[0]}</span>
        </span>
      {/each}
    {:else}<span class="tick text-muted-foreground whitespace-nowrap">
        Flights in log order
      </span>{/if}
    {#each trips as t, i (i)}
      <Button
        variant="ghost"
        class="trip absolute h-full overflow-visible border-0 p-0 outline-hidden hover:bg-transparent focus-visible:ring-0"
        style="left:{t.left}%; width:{t.right - t.left}%; top:0;"
        aria-pressed={replay.trip === i}
        aria-label="{tripCaption(t.trip)}, {t.trip.legs.length === 1
          ? '1 flight'
          : `${t.trip.legs.length} flights`}"
        onclick={() => pick(i)}
      >
        <span
          class="bar"
          style:left="calc({((t.from - t.left) / (t.right - t.left)) * 100}% -
          5px)"
          style:width="calc({((t.to - t.from) / (t.right - t.left)) * 100}% +
          10px)"
        ></span>
      </Button>
    {/each}
    {#each year.legs as l (l.id)}
      <span
        class="flight"
        class:first={firsts.has(l.i)}
        class:off={lit
          ? !lit.includes(l.i)
          : replay.trip !== null && l.i >= replay.landed}
        style:left="{positions[l.i]}%"
        aria-hidden="true"
      ></span>
    {/each}
    {#if head !== null}
      <span class="head bg-foreground" style:left="{head}%" aria-hidden="true"
      ></span>
    {/if}
  </div>
</div>

<style>
  .line {
    position: relative;
    height: 40px;
    margin: 6px 4px 0;
  }
  .line::before {
    content: '';
    position: absolute;
    inset: 11px 0 auto;
    height: 1px;
    background: color-mix(in oklab, var(--foreground) 18%, transparent);
  }
  .tick {
    position: absolute;
    top: 22px;
    width: calc(100% / 12);
    font-size: 10.5px;
    line-height: 16px;
    pointer-events: none;
  }
  .bar {
    position: absolute;
    top: 4px;
    height: 15px;
    border-radius: 8px;
    background: color-mix(in oklab, var(--foreground) 9%, transparent);
    transition: background-color 0.15s ease-out;
  }
  :global(.trip:hover) .bar {
    background: color-mix(in oklab, var(--foreground) 18%, transparent);
  }
  :global(.trip[aria-pressed='true']) .bar {
    background: color-mix(in oklab, var(--primary) 32%, transparent);
  }
  :global(.trip:focus-visible) .bar {
    box-shadow: 0 0 0 2px var(--ring);
  }
  .flight {
    position: absolute;
    top: 8px;
    width: 7px;
    height: 7px;
    margin-left: -3.5px;
    border-radius: 50%;
    background: rgb(59 130 246);
    pointer-events: none;
    transition: opacity 0.2s ease-out;
  }
  .flight.first {
    background: rgb(16 185 129);
  }
  .flight.off {
    opacity: 0.25;
  }
  .head {
    position: absolute;
    top: 0;
    width: 2px;
    height: 23px;
    margin-left: -1px;
    border-radius: 1px;
    pointer-events: none;
  }
  @media (max-width: 640px) {
    .dense .flight {
      width: 5px;
      height: 5px;
      top: 9px;
      margin-left: -2.5px;
    }
  }
</style>
