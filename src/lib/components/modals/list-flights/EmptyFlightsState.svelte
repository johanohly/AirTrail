<script lang="ts">
  import { Plus, PlaneTakeoff } from '@o7/icon/lucide';

  import { RouteArrow } from '#lib/components/display/index.ts';
  import { Button } from '#lib/components/ui/button/index.ts';
  import {
    FLIGHT_TIME_VIEW_COPY,
    type FlightTimeView,
  } from '#lib/flight/time-view.ts';
  import type { FlightData } from '#lib/utils/index.ts';
  import { emptyFlightsKind } from './empty-flights-state';

  const SAMPLE_CARDS = [
    { from: 'JFK', to: 'LHR', city: 'New York' },
    { from: 'HND', to: 'SIN', city: 'Tokyo' },
    { from: 'SFO', to: 'SEA', city: 'San Francisco' },
    { from: 'CDG', to: 'FCO', city: 'Paris' },
    { from: 'LAX', to: 'NRT', city: 'Los Angeles' },
  ];

  let {
    flights = [],
    hasTempFilters = false,
    hasFilters = false,
    timeView,
    timeViewHasFlights = true,
    onShowAllFlights,
    onShowAllTimes,
    onAddFlight,
  }: {
    flights?: FlightData[];
    hasTempFilters?: boolean;
    hasFilters?: boolean;
    timeView?: FlightTimeView;
    timeViewHasFlights?: boolean;
    onShowAllFlights?: () => void;
    onShowAllTimes?: () => void;
    onAddFlight?: () => void;
  } = $props();

  const cards = $derived(
    flights.length
      ? flights.slice(0, 5).map(({ from, to }) => ({
          from: from?.iata || from?.icao || 'N/A',
          to: to?.iata || to?.icao || 'N/A',
          city: from?.municipality || from?.name || 'Unknown',
        }))
      : SAMPLE_CARDS,
  );

  // Duplicate for infinite scroll illusion
  const scrollCards = $derived([...cards, ...cards]);

  const kind = $derived(
    emptyFlightsKind({
      hasFlights: flights.length > 0,
      hasTempFilters,
      hasFilters,
      timeView,
      timeViewHasFlights,
    }),
  );
  const viewing = $derived(
    timeView && timeView !== 'all' ? timeView : undefined,
  );
  const title = $derived.by(() => {
    if (kind === 'none') return 'No flights yet';
    if (kind === 'time-view') return `No ${viewing} flights`;
    return 'No flights found';
  });
  const description = $derived.by(() => {
    if (kind === 'none') {
      return 'Start logging your flights to track routes, airlines, and travel patterns over time.';
    }
    if (kind === 'temp') {
      return 'No flights match this airport or route. Try showing all flights or adjusting your filters.';
    }
    if (kind === 'time-view' && viewing) {
      return FLIGHT_TIME_VIEW_COPY[viewing].empty;
    }
    if (viewing) {
      return `None of your ${viewing} flights match the current filters.`;
    }
    return 'Your current filters don\u2019t match any flights. Try relaxing them to see results.';
  });
  const showAll = $derived(
    kind === 'temp'
      ? onShowAllFlights
      : kind === 'time-view'
        ? onShowAllTimes
        : undefined,
  );
</script>

<div
  class="mx-4 mb-4 flex flex-col items-center justify-center gap-6 rounded-lg border border-border px-4 py-10 md:mt-4 md:mx-0 md:mb-0 md:min-h-[500px]"
>
  <!-- Scrolling cards -->
  <div
    class="h-36 w-full max-w-64 overflow-hidden px-4 [mask-image:linear-gradient(transparent,black_10%,black_90%,transparent)]"
  >
    <div class="animate-infinite-scroll-y flex flex-col">
      {#each scrollCards as card, idx (idx)}
        <div
          class="mt-4 flex items-center gap-3 rounded-lg border border-border bg-card p-3 shadow-[0_4px_12px_0_#0000000D]"
        >
          <div class="flex min-w-0 flex-1 items-center gap-1.5">
            <span class="text-sm font-bold tracking-wide">
              {card.from}
            </span>
            <RouteArrow class="size-[14px] fill-muted-foreground" />
            <span class="text-sm font-bold tracking-wide">
              {card.to}
            </span>
          </div>
          <span class="truncate text-xs text-muted-foreground">
            {card.city}
          </span>
        </div>
      {/each}
    </div>
  </div>

  <!-- Text -->
  <div class="max-w-sm text-pretty text-center">
    <span class="text-base font-medium text-foreground">{title}</span>
    <p class="mt-2 text-pretty text-sm text-muted-foreground">
      {description}
    </p>
  </div>

  <!-- Actions -->
  <div class="flex items-center gap-2">
    {#if (kind === 'none' || (kind === 'time-view' && viewing === 'upcoming')) && onAddFlight}
      <Button class="gap-2" onclick={onAddFlight}>
        <Plus size={16} />
        Add flight
      </Button>
    {/if}
    {#if showAll}
      <Button variant="outline" class="gap-2" onclick={showAll}>
        <PlaneTakeoff size={16} />
        Show all flights
      </Button>
    {/if}
  </div>
</div>
