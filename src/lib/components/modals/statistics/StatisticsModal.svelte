<script lang="ts">
  import NumberFlow from '@number-flow/svelte';
  import { Plus } from '@o7/icon/lucide';
  import { tick } from 'svelte';

  import AirportDrillDown from './AirportDrillDown.svelte';
  import ChartDrillDown from './charts/ChartDrillDown.svelte';
  import ContinentDrillDown from './charts/ContinentDrillDown.svelte';
  import FlightsPerMonth from './charts/FlightsPerMonth.svelte';
  import FlightsPerWeekday from './charts/FlightsPerWeekday.svelte';
  import FlightsPerYear from './charts/FlightsPerYear.svelte';
  import BreakdownRow from './BreakdownRow.svelte';
  import DelayedFlightsSheet from './DelayedFlightsSheet.svelte';
  import { drillDownDepth, parseDrillDown, type DrillDown } from './drill-down';
  import PassportLink from './PassportLink.svelte';
  import PunctualityDrillDown from './PunctualityDrillDown.svelte';
  import PunctualitySection from './PunctualitySection.svelte';
  import RankedList from './RankedList.svelte';
  import RecordsSection from './RecordsSection.svelte';
  import SeatMap from './SeatMap.svelte';

  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import { completedLog, yearsIn } from '#lib/recap/recap-year.ts';
  import { recapPeople } from '#lib/components/recap/recap-url.ts';
  import AdminScopeBanner from '#lib/components/admin/AdminScopeBanner.svelte';
  import {
    createDefaultFilters,
    filterScope,
    hasFlightFilters,
    flightMatcher,
    perYearFilters,
    selectedFilterYears,
    toggleFilterYear,
  } from '#lib/components/flight-filters/model.ts';
  import { Button } from '#lib/components/ui/button/index.ts';
  import { HelpTooltip } from '#lib/components/ui/tooltip/index.ts';
  import { hasClientPermission } from '#lib/authorization/permissions.ts';
  import {
    FLIGHT_TIME_VIEW_COPY,
    type FlightTimeView,
  } from '#lib/flight/time-view.ts';
  import {
    flightScopeState,
    openModalsState,
    setFlightTimeView,
  } from '#lib/state.svelte.ts';
  import { Modal } from '#lib/components/ui/modal/index.ts';
  import type { ModalHistoryHandle } from '#lib/components/ui/modal/modal-history.ts';
  import ResponsiveFilters from '#lib/components/flight-filters/ResponsiveFilters.svelte';
  import TimeViewTabs from '#lib/components/flight-filters/TimeViewTabs.svelte';
  import type { FlightFilters } from '#lib/components/flight-filters/types.ts';
  import { type VisitedCountry, wasVisited } from '#lib/db/types.ts';
  import {
    COUNTRY_BAR_CHARTS,
    COUNTRY_CHARTS,
    countriesByContinentDetails,
    type FlightChartKey,
  } from '#lib/stats/aggregations.ts';
  import type { PunctualityGroupKey } from '#lib/stats/punctuality.ts';
  import { pluralize, type FlightData } from '#lib/utils/index.ts';
  import { isCompletedFlight } from '#lib/flight/timeline.ts';
  import { Duration } from '#lib/utils/datetime/index.ts';
  import { round } from '#lib/utils/number.ts';
  import {
    convertDistance,
    distanceUnitLabel,
  } from '#lib/utils/preferences/index.ts';
  import { getViewerPreferences } from '#lib/utils/preferences/viewer.ts';
  import { urlForView } from '#lib/view-paths.ts';

  let {
    open = $bindable<boolean>(),
    flights,
    filteredFlights,
    timeView,
    inTimeView,
    filters = $bindable(),
    visitedCountries = [],
    showFilters = true,
    seatUserId,
    showCountryStats = true,
    showReasons = true,
    showAirportUsage = true,
    onOpenFlight,
    onOpenAirport,
  }: {
    open?: boolean;
    flights: FlightData[];
    filteredFlights: FlightData[];
    /** Unset where there is no Upcoming/Past choice, as on share pages. */
    timeView?: FlightTimeView;
    /** Unset in All, where every flight belongs. */
    inTimeView?: (flight: FlightData) => boolean;
    filters: FlightFilters;
    visitedCountries?: VisitedCountry[];
    showFilters?: boolean;
    seatUserId?: string;
    showCountryStats?: boolean;
    // Shares leave flight reasons out, so the list would only say "No Data".
    showReasons?: boolean;
    // Shares leave runways, terminals and gates out too.
    showAirportUsage?: boolean;
    onOpenFlight?: (flightId: number) => void;
    onOpenAirport?: (airportId: number) => void;
  } = $props();

  const showScopeBanner = $derived(flightScopeState.current.scope !== 'mine');

  // Only flights that have landed have a punctuality to report.
  const completedFlights = $derived(
    filteredFlights.filter((f) => isCompletedFlight(f.raw)),
  );
  const showTimeView = $derived(timeView !== undefined && flights.length > 0);
  const flightsInTimeView = $derived(
    inTimeView ? flights.filter(inTimeView) : flights,
  );

  // Share pages have no filters, so there is nothing for a year to set.
  const canPickYear = $derived(showFilters);
  const selectedYears = $derived(
    canPickYear ? selectedFilterYears(filters).map(Number) : [],
  );
  // The one passenger filtered to, or else the user whose flights are shown.
  const recapPerson = $derived.by(() => {
    const { user } = page.data;
    if (!showFilters || !user) return null;
    const people = [user, ...recapPeople()];
    const [token, ...others] = filterScope(filters).passengerTokens ?? [];
    const picked =
      !others.length && people.find(({ id }) => `user:${id}` === token);
    return picked || (people.find(({ id }) => id === seatUserId) ?? null);
  });
  const recapLink = $derived.by(() => {
    if (!open || !recapPerson) return null;
    const years = yearsIn(completedLog(flights, recapPerson.id, new Date()));
    const picked = selectedYears.length === 1;
    const year = picked ? years.find((y) => y === selectedYears[0]) : years[0];
    if (!year) return null;
    // Of anyone but `seatUserId`, only the flights they shared are loaded.
    // Without a year, the recap finds their latest one itself.
    const partial = !!seatUserId && seatUserId !== recapPerson.id;
    return { person: recapPerson, year: picked || !partial ? year : undefined };
  });

  const flightsPerYearSource = $derived.by(() => {
    if (!canPickYear) return filteredFlights;
    const matchesYearFilters = flightMatcher(perYearFilters(filters), {
      seatUserId,
    });
    return flightsInTimeView.filter(matchesYearFilters);
  });

  const prefs = $derived(getViewerPreferences());

  const EARTH_CIRCUMFERENCE_KM = 40_075;
  const MOON_DISTANCE_KM = 384_400;
  const SUN_DISTANCE_KM = 149_597_870;

  let totalDuration = $derived.by(() =>
    Duration.fromSeconds(
      filteredFlights.reduce((acc, curr) => (acc += curr.duration ?? 0), 0),
    ),
  );
  let flightCount = $derived(filteredFlights.length);
  let totalDistance = $derived(
    filteredFlights.reduce((acc, curr) => (acc += curr.distance ?? 0), 0),
  );
  let totalDurationParts = $derived({
    days: totalDuration.days,
    hours: totalDuration.hours,
    minutes: totalDuration.minutes,
  });
  let airports = $derived(
    new Set(
      filteredFlights
        .filter((f) => f.from && f.to)
        .flatMap((f) => [f.from!.id, f.to!.id]),
    ).size,
  );
  let countriesCount = $derived(
    visitedCountries.filter(
      (c) => c.status === 'visited' || c.status === 'lived',
    ).length,
  );
  let earthCircumnavigations = $derived(totalDistance / EARTH_CIRCUMFERENCE_KM);

  let drillDown: DrillDown | null = $state.raw(null);
  let modalHistory: ModalHistoryHandle | undefined = $state();
  let wasOpen = $state(false);
  let scrollEl: HTMLElement | undefined;
  /** The control that opened each sheet, so focus can return to it. */
  let drillDownOpeners: (Element | null)[] = [];
  const drillDownOpen = $derived(drillDown !== null);
  // An airport opened from the airport list leaves the list open underneath,
  // so going back finds its search and scroll position unchanged.
  const chartSheet = $derived.by(() => {
    if (drillDown?.kind === 'chart') return drillDown;
    return drillDown?.kind === 'airport' && drillDown.fromAirportList
      ? { chart: 'airports' as const, entry: null }
      : null;
  });

  const countryStatus = $derived(
    COUNTRY_CHARTS['visited-country-status'].aggregate(visitedCountries),
  );
  const countriesByContinent = $derived(
    Object.entries(
      COUNTRY_BAR_CHARTS['countries-by-continent'].aggregate(visitedCountries),
    ).sort(([, a], [, b]) => b.visited - a.visited),
  );
  const countriesByContinentDetailsData = $derived(
    countriesByContinentDetails(visitedCountries),
  );

  const firstYear = $derived(
    filteredFlights.reduce<number | null>((first, flight) => {
      const year = flight.date?.getFullYear();
      if (year == null || Number.isNaN(year)) return first;
      return first === null || year < first ? year : first;
    }, null),
  );
  const averageDuration = $derived.by(() => {
    const timed = filteredFlights.filter((flight) => flight.duration);
    if (!timed.length) return null;
    const total = timed.reduce((sum, f) => sum + (f.duration ?? 0), 0);
    return Duration.fromSeconds(Math.round(total / timed.length));
  });
  const airportCountries = $derived(
    new Set(
      filteredFlights
        .flatMap((f) => [f.from?.country, f.to?.country])
        .filter(Boolean),
    ).size,
  );

  const canAddFlight = $derived(
    showFilters &&
      hasClientPermission(page.data.authorization, 'flight.create.own'),
  );
  const canImport = $derived(
    showFilters &&
      hasClientPermission(page.data.authorization, 'flight.import.own'),
  );

  const openDrillDown = (next: DrillDown) => {
    drillDownOpeners[drillDownDepth(drillDown)] = document.activeElement;
    drillDown = next;
    modalHistory?.push(next);
  };

  const openChart = (chart: FlightChartKey, entry?: string) =>
    openDrillDown(
      showAirportUsage && chart === 'airports' && entry
        ? { kind: 'airport', code: entry, fromAirportList: false }
        : { kind: 'chart', chart, entry: entry ?? null },
    );

  const openContinent = (continent: string) =>
    openDrillDown({ kind: 'continent', continent });

  const openPunctuality = (group: PunctualityGroupKey, entry?: string) =>
    openDrillDown({ kind: 'punctuality', group, entry: entry ?? null });

  const restoreDrilldown = async (state: unknown) => {
    const next = parseDrillDown(state);
    const depth = drillDownDepth(next);
    const closing = depth < drillDownDepth(drillDown);

    // When the sheet unmounts with focus inside it, the dialog's focus scope
    // moves focus to the first control at the top, which scrolls the
    // statistics back up. Parking focus on the dialog first avoids that.
    if (closing) {
      const dialog = scrollEl?.closest('[role="dialog"]');
      if (dialog instanceof HTMLElement) dialog.focus({ preventScroll: true });
    }

    drillDown = next;
    if (!closing) return;

    // Once what's underneath is interactive again, keyboard users resume on
    // the row that opened the drill-down.
    await tick();
    const opener = drillDownOpeners[depth];
    drillDownOpeners.length = depth;
    if (opener instanceof HTMLElement && opener.isConnected) {
      opener.focus({ preventScroll: true });
    }
  };

  $effect(() => {
    const closedFromDrilldown = wasOpen && !open && drillDown;
    wasOpen = open;

    if (closedFromDrilldown) {
      drillDownOpeners = [];
      drillDown = null;
    }

    if (open) {
      setTimeout(() => {
        flightCount = filteredFlights.length;
        totalDistance = filteredFlights.reduce(
          (acc, curr) => (acc += curr.distance ?? 0),
          0,
        );
        earthCircumnavigations = totalDistance / EARTH_CIRCUMFERENCE_KM;
        const duration = Duration.fromSeconds(
          filteredFlights.reduce((acc, curr) => (acc += curr.duration ?? 0), 0),
        );
        totalDurationParts = {
          days: duration.days,
          hours: duration.hours,
          minutes: duration.minutes,
        };
        airports = new Set(
          filteredFlights
            .filter((f) => f.from && f.to)
            .flatMap((f) => [f.from!.id, f.to!.id]),
        ).size;
        countriesCount = visitedCountries.filter(wasVisited).length;
      }, 200);
    } else {
      flightCount = 0;
      totalDistance = 0;
      totalDurationParts = { days: 0, hours: 0, minutes: 0 };
      airports = 0;
      countriesCount = 0;
      earthCircumnavigations = 0;
    }
  });
</script>

{#snippet total(
  label: string,
  sub: string | import('svelte').Snippet | null,
  cell: string,
  value: import('svelte').Snippet,
)}
  <div class={['min-w-0 border-b py-3 lg:border-b-0', cell]}>
    <div class="text-[13px] text-muted-foreground">{label}</div>
    <div
      class="mt-0.5 flex items-baseline gap-1 whitespace-nowrap text-xl font-bold tracking-tight lg:text-[26px]"
    >
      {@render value()}
    </div>
    {#if sub}
      <div class="truncate text-[13px] text-muted-foreground">
        {#if typeof sub === 'string'}{sub}{:else}{@render sub()}{/if}
      </div>
    {/if}
  </div>
{/snippet}

{#snippet section(title: string, body: import('svelte').Snippet)}
  <section
    class="grid gap-3 border-b py-5 last:border-b-0 lg:grid-cols-[136px_minmax(0,1fr)] lg:gap-4"
  >
    <h3
      class="text-lg font-bold tracking-tight lg:text-[15px] lg:font-semibold"
    >
      {title}
    </h3>
    <div class="min-w-0">{@render body()}</div>
  </section>
{/snippet}

{#snippet lists(keys: FlightChartKey[], columns?: string)}
  <div
    class={[
      'grid gap-x-7 gap-y-6 sm:grid-cols-2',
      columns ?? (keys.length === 4 ? 'lg:grid-cols-4' : 'lg:grid-cols-3'),
    ]}
  >
    {#each keys as chartKey (chartKey)}
      <RankedList
        {chartKey}
        flights={filteredFlights}
        {seatUserId}
        onOpen={openChart}
      />
    {/each}
  </div>
{/snippet}

{#snippet whenCharts()}
  <!-- From the unfiltered year count, so picking a quiet year doesn't resize
       the charts under the pointer -->
  {@const compact = flightsPerYearSource.length < 5}
  <div class="grid gap-6 lg:grid-cols-[1.25fr_1.25fr_0.85fr] lg:gap-10">
    <div class="min-w-0">
      <h4 class="mb-1 text-[13px] font-semibold">Per year</h4>
      <FlightsPerYear
        flights={flightsPerYearSource}
        selected={selectedYears}
        {compact}
        onSelect={canPickYear
          ? (year) => (filters = toggleFilterYear(filters, String(year)))
          : undefined}
      />
    </div>
    <div class="min-w-0">
      <h4 class="mb-1 text-[13px] font-semibold">Per month</h4>
      <FlightsPerMonth flights={filteredFlights} {compact} />
    </div>
    <div class="min-w-0">
      <h4 class="mb-1 text-[13px] font-semibold">Per weekday</h4>
      <FlightsPerWeekday flights={filteredFlights} {compact} />
    </div>
  </div>
{/snippet}

{#snippet countries()}
  {#if countriesCount === 0 && visitedCountries.length === 0}
    <div class="flex max-w-md items-center justify-between gap-3">
      <p class="text-sm text-muted-foreground">
        Tracked separately from flights.
      </p>
      <Button href={resolve('visited-countries')} variant="secondary" size="sm">
        <Plus size={16} />
        Add
      </Button>
    </div>
  {:else}
    <div class="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:gap-7">
      <div>
        <div class="text-[13px] text-muted-foreground">Lived or visited</div>
        <div class="text-[26px] font-bold tracking-tight">
          <NumberFlow value={countriesCount} />
        </div>
        <div class="text-[13px] text-muted-foreground">
          {countryStatus.Lived ?? 0} lived, {countryStatus.Visited ?? 0} visited,
          {countryStatus.Wishlist ?? 0} wishlist
        </div>
      </div>
      <div class="space-y-0.5">
        {#each countriesByContinent as [continent, { visited, total: all }] (continent)}
          <BreakdownRow
            share={all ? visited / all : 0}
            value="{visited} of {all}"
            onclick={() => openContinent(continent)}
          >
            <span class="truncate">{continent}</span>
          </BreakdownRow>
        {/each}
      </div>
    </div>
  {/if}
{/snippet}

{#snippet emptyState()}
  <div class="max-w-md py-10">
    {#if flights.length === 0}
      <h3 class="text-xl font-bold tracking-tight">No flights yet</h3>
      <p class="mt-1 text-sm text-muted-foreground">
        Statistics appear once you have flights.
        {#if canAddFlight && canImport}
          Add one, or import your history from another tracker.
        {/if}
      </p>
      <div class="mt-4 flex gap-2">
        {#if canAddFlight}
          <Button onclick={() => (openModalsState.addFlight = true)}>
            Add flight
          </Button>
        {/if}
        {#if canImport}
          <Button
            variant="ghost"
            onclick={() => {
              openModalsState.settingsTab = 'import';
              openModalsState.settings = true;
            }}
          >
            Import
          </Button>
        {/if}
      </div>
    {:else if timeView && timeView !== 'all' && (!hasFlightFilters(filters) || flightsInTimeView.length === 0)}
      <h3 class="text-xl font-bold tracking-tight">
        No {timeView} flights
      </h3>
      <p class="mt-1 text-sm text-muted-foreground">
        {FLIGHT_TIME_VIEW_COPY[timeView].empty}
      </p>
      <Button
        class="mt-4"
        variant="outline"
        onclick={() => setFlightTimeView('all')}
      >
        Show all flights
      </Button>
    {:else}
      <h3 class="text-xl font-bold tracking-tight">No flights match</h3>
      <p class="mt-1 text-sm text-muted-foreground">
        None of your {flightsInTimeView.length}
        {timeView && timeView !== 'all' ? `${timeView} ` : ''}{pluralize(
          flightsInTimeView.length,
          'flight',
        )} fit the current filters.
      </p>
      <Button
        class="mt-4"
        variant="outline"
        onclick={() => (filters = createDefaultFilters())}
      >
        Clear filters
      </Button>
    {/if}
  </div>
{/snippet}

{#snippet flightsValue()}<NumberFlow value={flightCount} />{/snippet}
{#snippet distanceSub()}
  <!-- The Moon and the Sun go in a popover, where there is room. A popover
       rather than a tooltip, so a tap opens it too. -->
  <HelpTooltip>
    <span class="underline decoration-dotted underline-offset-2">
      {round(earthCircumnavigations, 2)}× around Earth
    </span>
    {#snippet content()}
      <p>{round(totalDistance / MOON_DISTANCE_KM, 2)}× to the Moon</p>
      <p>{round(totalDistance / SUN_DISTANCE_KM, 4)}× to the Sun</p>
    {/snippet}
  </HelpTooltip>
{/snippet}
{#snippet distanceValue()}
  <NumberFlow
    value={convertDistance(totalDistance, prefs)}
    format={{ maximumFractionDigits: 0 }}
  />
  <span class="text-sm font-medium tracking-normal text-muted-foreground">
    {distanceUnitLabel(prefs)}
  </span>
{/snippet}
{#snippet durationValue()}
  {#if totalDuration.days}<span>
      <NumberFlow value={totalDurationParts.days} />d
    </span>{/if}
  {#if totalDuration.hours}<span>
      <NumberFlow value={totalDurationParts.hours} />h
    </span>{/if}
  {#if totalDuration.minutes}<span>
      <NumberFlow value={totalDurationParts.minutes} />m
    </span>{:else if !totalDuration.days && !totalDuration.hours}0m{/if}
{/snippet}
{#snippet airportsValue()}<NumberFlow value={airports} />{/snippet}
{#snippet countriesValue()}
  <NumberFlow value={countriesCount} />
  {#if countriesCount === 0}
    <Button
      href={resolve('visited-countries')}
      variant="secondary"
      size="sm"
      class="ml-1 h-6 px-2 font-medium tracking-normal"
    >
      <Plus size={14} />
      Add
    </Button>
  {/if}
{/snippet}

<Modal
  bind:open
  bind:historyHandle={modalHistory}
  class="max-w-full h-full grid-rows-[minmax(0,1fr)] overflow-hidden rounded-none!"
  dialogOnly
  dialogNoPadding
  closeButton={!drillDownOpen}
  historyUrl={() => urlForView('statistics')}
  onHistoryStateChange={restoreDrilldown}
>
  <!-- Scrolls in here, so a drill-down sheet stays on screen however far down
       the row that opened it was -->
  <div
    bind:this={scrollEl}
    class="h-full min-h-0 overflow-y-auto p-6"
    inert={drillDownOpen}
  >
    <div
      class="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-5 gap-y-3"
    >
      <h2 class="h-9 text-3xl font-bold tracking-tight">Statistics</h2>
      <div class="col-span-2 row-start-2 min-w-0 space-y-3">
        {#if showScopeBanner}
          <AdminScopeBanner />
        {/if}
        {#if showTimeView}
          <TimeViewTabs class="sm:hidden" />
        {/if}
        {#if showFilters}
          <div class="flex items-start gap-3">
            {#if showTimeView}
              <TimeViewTabs class="hidden flex-none sm:flex" />
            {/if}
            <div class="flex-1">
              <ResponsiveFilters {flights} bind:filters />
            </div>
          </div>
        {/if}
      </div>
      {#if recapLink}
        <div class="col-start-2 row-start-1 flex h-9 min-w-0 items-center pr-8">
          <PassportLink {...recapLink} />
        </div>
      {/if}
    </div>

    {#if filteredFlights.length === 0}
      {@render emptyState()}
    {:else}
      <div
        class={[
          'mt-4 grid grid-cols-6 border-t lg:border-b',
          showCountryStats
            ? 'lg:grid-cols-[0.8fr_1.25fr_1.1fr_0.8fr_0.95fr]'
            : 'lg:grid-cols-[0.8fr_1.25fr_1.1fr_0.8fr]',
        ]}
      >
        {@render total(
          'Flights',
          firstYear && !selectedYears.length ? `since ${firstYear}` : null,
          showCountryStats
            ? 'order-1 col-span-2 lg:order-none lg:col-span-1'
            : 'order-1 col-span-3 lg:order-none lg:col-span-1',
          flightsValue,
        )}
        {@render total(
          'Distance',
          distanceSub,
          'order-4 col-span-3 lg:order-none lg:col-span-1 lg:border-l lg:pl-6',
          distanceValue,
        )}
        {@render total(
          'Duration',
          averageDuration
            ? `${averageDuration.toString(true)} per flight`
            : null,
          'order-5 col-span-3 border-l pl-3 lg:order-none lg:col-span-1 lg:pl-6',
          durationValue,
        )}
        {@render total(
          'Airports',
          `in ${airportCountries} ${pluralize(airportCountries, 'country', 'countries')}`,
          showCountryStats
            ? 'order-2 col-span-2 border-l pl-3 lg:order-none lg:col-span-1 lg:pl-6'
            : 'order-2 col-span-3 border-l pl-3 lg:order-none lg:col-span-1 lg:pl-6',
          airportsValue,
        )}
        {#if showCountryStats}
          {@render total(
            'Countries',
            countryStatus.Wishlist
              ? `${countryStatus.Wishlist} on wishlist`
              : null,
            'order-3 col-span-2 border-l pl-3 lg:order-none lg:col-span-1 lg:pl-6',
            countriesValue,
          )}
        {/if}
      </div>

      {#snippet whereLists()}
        {@render lists(['airports', 'routes', 'countries', 'continents'])}
      {/snippet}
      {#snippet aircraftLists()}
        {@render lists(['airlines', 'aircraft-models', 'aircraft-regs'])}
      {/snippet}
      {#snippet boardSection()}
        <!-- Wide screens get the seat map beside the lists, narrow ones stack
             it below them. -->
        <div
          class="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] lg:gap-10"
        >
          {@render lists(
            showReasons
              ? ['seat-class', 'seat', 'reason', 'seat-numbers']
              : ['seat-class', 'seat', 'seat-numbers'],
            'lg:grid-cols-1 lg:content-start lg:self-start',
          )}
          <SeatMap
            flights={filteredFlights}
            {seatUserId}
            onOpen={(seat) => openChart('seat-numbers', seat)}
          />
        </div>
      {/snippet}
      {@render section('When', whenCharts)}
      {@render section('Where', whereLists)}
      {@render section('Airlines and aircraft', aircraftLists)}
      {@render section('On board', boardSection)}
      {#snippet punctuality()}
        <PunctualitySection
          flights={completedFlights}
          onOpenGroup={openPunctuality}
          onOpenDelayedFlights={() =>
            openDrillDown({ kind: 'delayed-flights' })}
          {onOpenFlight}
        />
      {/snippet}
      {#snippet records()}
        <RecordsSection
          flights={filteredFlights}
          {onOpenFlight}
          {onOpenAirport}
        />
      {/snippet}
      {@render section('Punctuality', punctuality)}
      {@render section('Records', records)}
    {/if}
    {#if showCountryStats}
      {@render section('Countries', countries)}
    {/if}
  </div>

  {#if chartSheet}
    <div class="contents" inert={drillDown?.kind === 'airport'}>
      <ChartDrillDown
        chartKey={chartSheet.chart}
        initialEntry={chartSheet.entry}
        flights={filteredFlights}
        onBack={() => modalHistory?.back()}
        {onOpenFlight}
        onOpenEntry={showAirportUsage && chartSheet.chart === 'airports'
          ? (code) =>
              openDrillDown({ kind: 'airport', code, fromAirportList: true })
          : undefined}
        {seatUserId}
      />
    </div>
  {/if}
  {#if drillDown?.kind === 'airport'}
    <AirportDrillDown
      code={drillDown.code}
      fromAirportList={drillDown.fromAirportList}
      flights={filteredFlights}
      onBack={() => modalHistory?.back()}
      {onOpenFlight}
    />
  {:else if drillDown?.kind === 'continent'}
    <ContinentDrillDown
      continent={drillDown.continent}
      countries={countriesByContinentDetailsData[drillDown.continent] || []}
      onBack={() => modalHistory?.back()}
    />
  {:else if drillDown?.kind === 'punctuality'}
    <PunctualityDrillDown
      group={drillDown.group}
      initialEntry={drillDown.entry}
      flights={completedFlights}
      onBack={() => modalHistory?.back()}
      {onOpenFlight}
    />
  {:else if drillDown?.kind === 'delayed-flights'}
    <DelayedFlightsSheet
      flights={completedFlights}
      onBack={() => modalHistory?.back()}
      {onOpenFlight}
    />
  {/if}
</Modal>
