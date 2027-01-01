<script lang="ts">
  import {
    ArrowRight,
    ChevronDown,
    ChevronLeft,
    ChevronRight,
    X,
  } from '@o7/icon/lucide';
  import { slide } from 'svelte/transition';

  import type { ImportSession } from '../../import-session.svelte';
  import { unfold } from '../unfold';

  import FlightDetails from './FlightDetails.svelte';
  import YearBars from './YearBars.svelte';

  import { Button } from '#lib/components/ui/button/index.ts';
  import type { FlightState } from '#lib/import/review/flight-states.ts';
  import { codeOf } from '#lib/import/review/merge-results.ts';
  import { cn, pluralize } from '#lib/utils/index.ts';

  let {
    session,
    year = $bindable(),
  }: { session: ImportSession; year: number | null } = $props();

  let openFlight = $state<number | null>(null);

  const { flights } = $derived(session.merged);
  const timeOf = (date: string | null) => Date.parse(`${date}T00:00:00Z`);
  /** With a typo such as the year 202, only years with flights get a bar. */
  const MAX_SPAN = 150;
  const years = $derived.by(() => {
    const byYear = new Map<number, number[]>();
    for (const [index, { date }] of flights.entries()) {
      // A date that doesn't exist is in the list of problems.
      if (Number.isNaN(timeOf(date))) continue;
      const key = Number(date!.slice(0, 4));
      const known = byYear.get(key);
      if (known) known.push(index);
      else byYear.set(key, [index]);
    }
    if (!byYear.size) return [];
    const first = Math.min(...byYear.keys());
    const span = Math.max(...byYear.keys()) - first + 1;
    const shownYears =
      span > MAX_SPAN
        ? [...byYear.keys()].sort((a, b) => a - b)
        : Array.from({ length: span }, (_, i) => first + i);
    return shownYears.map((year) => ({
      year,
      flights: byYear.get(year) ?? [],
    }));
  });
  const filled = $derived(years.filter(({ flights }) => flights.length));
  const position = $derived(filled.findIndex((item) => item.year === year));
  const shown = $derived(
    (filled[position]?.flights ?? []).toSorted((a, b) =>
      flights[a]!.date!.localeCompare(flights[b]!.date!),
    ),
  );

  /** What sets a flight apart. Without a note, it is going to be added. */
  const NOTES: Partial<Record<FlightState, string>> = {
    known: 'Already in AirTrail',
    completed: 'Gets missing details',
    updated: 'Got missing details',
    added: 'Added',
    repeated: 'Twice in your files',
    blocked: 'Airport unknown',
    refused: "Can't be imported",
  };
  const isQuiet = (state: FlightState) =>
    ['known', 'completed', 'updated', 'repeated'].includes(state);

  // Plain dates, which are on another day in some time zones.
  const day = new Intl.DateTimeFormat(undefined, {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
  const month = new Intl.DateTimeFormat(undefined, {
    month: 'short',
    timeZone: 'UTC',
  });
  const dateOf = ({ date, datePrecision }: (typeof flights)[number]) => {
    if (datePrecision === 'year') return '';
    return (datePrecision === 'month' ? month : day).format(timeOf(date));
  };
</script>

{#if filled.length}
  <section aria-label="Flights by year">
    {#if filled.length > 2}
      <YearBars {years} bind:year />
    {/if}
    {#if year === null}
      <Button
        variant="ghost"
        size="sm"
        class="-ml-3 mt-1 text-muted-foreground"
        onclick={() => (year = filled.at(-1)!.year)}
      >
        Look through the flights
      </Button>
    {:else}
      <div transition:slide={unfold()}>
        <div class="mt-2 rounded-lg border">
          <div class="flex items-center gap-1 border-b py-1 pl-3 pr-1">
            <p class="flex-1 text-sm font-medium tabular-nums" role="status">
              {year}, {shown.length.toLocaleString()}
              {pluralize(shown.length, 'flight')}
            </p>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Year before"
              disabled={position <= 0}
              onclick={() => (year = filled[position - 1]!.year)}
            >
              <ChevronLeft size={16} />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Year after"
              disabled={position === filled.length - 1}
              onclick={() => (year = filled[position + 1]!.year)}
            >
              <ChevronRight size={16} />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Close the list"
              onclick={() => (year = null)}
            >
              <X size={16} />
            </Button>
          </div>
          <ul
            class="max-h-72 divide-y overflow-y-auto overscroll-contain text-sm"
          >
            {#each shown as index (index)}
              {@const flight = flights[index]!}
              {@const { state } = session.statuses[index]!}
              <li
                class="[contain-intrinsic-size:auto_2.25rem] [content-visibility:auto]"
              >
                <button
                  type="button"
                  aria-expanded={openFlight === index}
                  onclick={() =>
                    (openFlight = openFlight === index ? null : index)}
                  class={cn(
                    'grid w-full grid-cols-[3.5rem_minmax(0,1fr)_auto_auto] items-center gap-3 px-3 py-2 text-left tabular-nums outline-none transition-colors hover:bg-card-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                    isQuiet(state) && 'text-muted-foreground',
                  )}
                >
                  <span class="text-muted-foreground">{dateOf(flight)}</span>
                  <span class="flex min-w-0 items-center gap-1.5">
                    <span class="truncate">
                      {codeOf(session.merged, index, 'from')}
                    </span>
                    <ArrowRight
                      size={13}
                      class="shrink-0 text-muted-foreground"
                    />
                    <span class="sr-only">to</span>
                    <span class="truncate">
                      {codeOf(session.merged, index, 'to')}
                    </span>
                    <span class="ml-1 text-muted-foreground max-sm:hidden">
                      {flight.flightNumber}
                    </span>
                  </span>
                  <span class="text-xs text-muted-foreground">
                    {NOTES[state] ?? ''}
                  </span>
                  <ChevronDown
                    size={14}
                    class={cn(
                      'text-muted-foreground transition-transform motion-reduce:transition-none',
                      openFlight === index && 'rotate-180',
                    )}
                  />
                </button>
                {#if openFlight === index}
                  <div transition:slide={unfold()}>
                    <FlightDetails {session} {index} />
                  </div>
                {/if}
              </li>
            {/each}
          </ul>
        </div>
      </div>
    {/if}
  </section>
{/if}
