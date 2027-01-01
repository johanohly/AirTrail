<script lang="ts">
  import type { Snippet } from 'svelte';

  import { sortByDepartureDesc } from '../list-flights/flight-list-groups';
  import { createDetailsLookup } from './breakdown';
  import BreakdownLabel from './BreakdownLabel.svelte';
  import BreakdownRow from './BreakdownRow.svelte';
  import DrillDownFlights from './DrillDownFlights.svelte';
  import DrillDownSheet from './DrillDownSheet.svelte';
  import { revealMore } from './reveal-more';
  import RunwayCompass from './RunwayCompass.svelte';

  import * as Tabs from '#lib/components/ui/tabs/index.ts';
  import { HelpTooltip } from '#lib/components/ui/tooltip/index.ts';
  import { isCompletedFlight } from '#lib/flight/timeline.ts';
  import {
    codeForAirport,
    type FlightChartKey,
  } from '#lib/stats/aggregations.ts';
  import { airportPunctuality, typicalTaxi } from '#lib/stats/airport-times.ts';
  import {
    airportUsage,
    airportVisits,
    flightsOf,
    type AirportUsageField,
    type AirportVisit,
  } from '#lib/stats/airport-usage.ts';
  import {
    DELAY_THRESHOLD_MINUTES,
    formatDelay,
    formatSignedDelay,
  } from '#lib/stats/punctuality.ts';
  import { distanceRecords, durationRecords } from '#lib/stats/records.ts';
  import { pluralize, type FlightData } from '#lib/utils/index.ts';
  import { countryFromAlpha2 } from '#lib/utils/data/countries.ts';
  import { Duration } from '#lib/utils/datetime/index.ts';
  import { formatDistance } from '#lib/utils/preferences/index.ts';
  import { getViewerPreferences } from '#lib/utils/preferences/viewer.ts';

  type Direction = 'all' | AirportVisit['direction'];

  const VISIBLE_ROWS = 3;
  const DESTINATION_TITLES: Record<Direction, string> = {
    all: 'Destinations and origins',
    departure: 'Destinations',
    arrival: 'Origins',
  };
  const FIELDS: {
    field: AirportUsageField;
    title: string;
    noun: string;
    /** The ranked list whose row labels (logos, flags, names) this reuses. */
    labelKey?: FlightChartKey;
  }[] = [
    { field: 'airport', title: '', noun: 'airport', labelKey: 'airports' },
    {
      field: 'airline',
      title: 'Airlines',
      noun: 'airline',
      labelKey: 'airlines',
    },
    {
      field: 'aircraft',
      title: 'Aircraft types',
      noun: 'aircraft type',
      labelKey: 'aircraft-models',
    },
    { field: 'runway', title: 'Runways', noun: 'runway' },
    { field: 'terminal', title: 'Terminals', noun: 'terminal' },
    { field: 'gate', title: 'Gates', noun: 'gate' },
  ];

  let {
    code,
    flights,
    fromAirportList,
    onBack,
    onOpenFlight,
  }: {
    code: string;
    flights: FlightData[];
    /** Opened from the list of all airports, which stays open underneath. */
    fromAirportList: boolean;
    onBack: () => void;
    onOpenFlight?: (flightId: number) => void;
  } = $props();

  const prefs = $derived(getViewerPreferences());

  const allVisits = $derived(airportVisits(sortByDepartureDesc(flights), code));
  const departures = $derived(
    allVisits.filter((visit) => visit.direction === 'departure'),
  );
  const arrivals = $derived(
    allVisits.filter((visit) => visit.direction === 'arrival'),
  );
  const airport = $derived.by(() => {
    const flight = allVisits[0]?.flight;
    return codeForAirport(flight?.from) === code ? flight?.from : flight?.to;
  });
  const subtitle = $derived(
    [
      code,
      airport?.municipality,
      airport && countryFromAlpha2(airport.country)?.name,
    ]
      .filter(Boolean)
      .join(' · '),
  );

  let direction = $state<Direction>('all');
  const visits = $derived(
    { all: allVisits, departure: departures, arrival: arrivals }[direction],
  );
  const sections = $derived(
    FIELDS.map((section) => ({
      ...section,
      title:
        section.field === 'airport'
          ? DESTINATION_TITLES[direction]
          : section.title,
      ...airportUsage(visits, section.field),
      detailsFor:
        section.labelKey &&
        createDetailsLookup(section.labelKey, flightsOf(visits)),
    })),
  );

  const completed = $derived(
    visits.filter((visit) => isCompletedFlight(visit.flight.raw)),
  );
  const taxiTimes = $derived(
    [
      {
        label: 'Typical taxi out',
        taxi: typicalTaxi(completed, 'departure'),
        detail: 'gate to takeoff',
      },
      {
        label: 'Typical taxi in',
        taxi: typicalTaxi(completed, 'arrival'),
        detail: 'landing to gate',
      },
    ].flatMap(({ label, taxi, detail }) =>
      taxi ? [{ label, value: formatDelay(taxi.minutes), detail }] : [],
    ),
  );

  const punctuality = $derived(
    [
      {
        id: 'late:departure',
        label: 'Late departures',
        ...airportPunctuality(completed, 'departure'),
      },
      {
        id: 'late:arrival',
        label: 'Late arrivals',
        ...airportPunctuality(completed, 'arrival'),
      },
    ].filter(({ assessed }) => assessed > 0),
  );

  const records = $derived.by(() => {
    const flown = flightsOf(visits);
    // A single flight would be the longest and the shortest at once.
    if (flown.length < 2) return [];
    const distance = distanceRecords(flown);
    const duration = durationRecords(flown);
    const inKm = (km: number) => formatDistance(km, prefs);
    const inTime = (seconds: number) =>
      Duration.fromSeconds(seconds).toString(true);
    return [
      { label: 'Longest route', record: distance.highest, format: inKm },
      { label: 'Shortest route', record: distance.lowest, format: inKm },
      { label: 'Longest flight', record: duration.highest, format: inTime },
      { label: 'Shortest flight', record: duration.lowest, format: inTime },
    ].flatMap(({ label, record, format }) =>
      record
        ? [{ label, flight: record.flight, value: format(record.value) }]
        : [],
    );
  });

  let expandedRow = $state<string | null>(null);
  let hoveredRow = $state<string | null>(null);
  let focusedRow = $state<string | null>(null);
  const highlightedRow = $derived(hoveredRow ?? focusedRow);
  let fullyExpanded: string[] = $state([]);
  let longLists: AirportUsageField[] = $state([]);

  const toggle = (id: string) => (expandedRow = expandedRow === id ? null : id);

  /** Toggles a runway's row from its arrow, or shows the row if it's hidden. */
  const selectRunway = (key: string, rowVisible: boolean) => {
    const id = `runway:${key}`;
    if (rowVisible) return toggle(id);
    expandedRow = id;
    longLists = [...longLists, 'runway'];
  };
</script>

{#snippet flightList(
  id: string,
  rowFlights: FlightData[],
  below?: Snippet<[FlightData]>,
)}
  <DrillDownFlights
    flights={rowFlights}
    showAll={fullyExpanded.includes(id)}
    onShowAll={() => (fullyExpanded = [...fullyExpanded, id])}
    {onOpenFlight}
    {below}
  />
{/snippet}

{#snippet flag()}
  {#if airport}
    <img
      src="https://flagcdn.com/{airport.country.toLowerCase()}.svg"
      alt=""
      title={airport.country.toUpperCase()}
      class="h-4 w-6 shrink-0 rounded-[2px] object-cover shadow-xs"
      decoding="async"
    />
  {/if}
{/snippet}

{#snippet punctualitySection()}
  {#if punctuality.length > 0 || taxiTimes.length > 0}
    <section class="mt-5" aria-label="Punctuality">
      <h3 class="mb-1.5 flex items-center gap-1 text-[13px] font-semibold">
        Punctuality
        <HelpTooltip
          text="Late means more than {DELAY_THRESHOLD_MINUTES} minutes behind schedule. Late departures left here late, while “Delays by departing airport” counts flights that landed late. Taxi times are the median across your flights."
        />
      </h3>
      {#if taxiTimes.length > 0}
        <dl class="mb-2 grid grid-cols-2 gap-x-5 px-2">
          {#each taxiTimes as { label, value, detail } (label)}
            <div class="min-w-0">
              <dt class="text-[13px] text-muted-foreground">{label}</dt>
              <dd class="text-lg font-bold tracking-tight">
                {value}
                <span
                  class="text-[13px] font-normal tracking-normal text-muted-foreground"
                >
                  {detail}
                </span>
              </dd>
            </div>
          {/each}
        </dl>
      {/if}
      <div class="space-y-0.5">
        {#each punctuality as { id, label, assessed, late } (id)}
          {@const delays = new Map(
            late.map(({ flight, delayMinutes }) => [flight.id, delayMinutes]),
          )}
          {#snippet delayOf(flight: FlightData)}
            <div
              class="-mt-1 pr-1 text-right text-[13px] font-medium tabular-nums text-muted-foreground"
            >
              {formatSignedDelay(delays.get(flight.id)!)}
            </div>
          {/snippet}
          <BreakdownRow
            share={late.length / assessed}
            value="{late.length} of {assessed} · {Math.round(
              (late.length / assessed) * 100,
            )}%"
            expanded={late.length > 0 ? expandedRow === id : undefined}
            onclick={late.length > 0 ? () => toggle(id) : undefined}
          >
            {label}
          </BreakdownRow>
          {#if expandedRow === id && late.length > 0}
            {@render flightList(
              `${id}:${direction}`,
              late.map(({ flight }) => flight),
              delayOf,
            )}
          {/if}
        {/each}
      </div>
    </section>
  {/if}
{/snippet}

<DrillDownSheet
  title={airport?.name ?? code}
  {subtitle}
  leading={flag}
  backLabel={fromAirportList ? 'Airports' : 'Statistics'}
  stacked={fromAirportList}
  {onBack}
>
  <Tabs.Root
    value={direction}
    onValueChange={(value) => {
      direction = value as Direction;
      // A row or arrow that goes away never reports that the pointer left.
      hoveredRow = null;
    }}
  >
    <Tabs.List class="grid h-9 w-full grid-cols-3">
      {#each [{ value: 'all', label: 'All', count: allVisits.length }, { value: 'departure', label: 'Departures', count: departures.length }, { value: 'arrival', label: 'Arrivals', count: arrivals.length }] as tab (tab.value)}
        <Tabs.Trigger value={tab.value} class="gap-1.5">
          {tab.label}
          <span class="tabular-nums opacity-60">{tab.count}</span>
        </Tabs.Trigger>
      {/each}
    </Tabs.List>
  </Tabs.Root>

  {#each sections as { field, title, noun, labelKey, detailsFor, entries, missing } (field)}
    {@const visible = longLists.includes(field)
      ? entries
      : entries.slice(0, VISIBLE_ROWS)}
    {@const hidden = entries.length - visible.length}
    {#if entries.length > 0}
      <section class="mt-5" aria-label={title}>
        <h3 class="mb-1.5 text-[13px] font-semibold">{title}</h3>
        {#if field === 'runway'}
          <RunwayCompass
            {entries}
            highlighted={entries.find(
              ({ key }) => (highlightedRow ?? expandedRow) === `runway:${key}`,
            )?.key}
            onhover={(key) => (hoveredRow = key && `runway:${key}`)}
            onselect={(key) =>
              selectRunway(
                key,
                visible.some((entry) => entry.key === key),
              )}
          />
        {/if}
        <div class="space-y-0.5">
          {#each visible as entry (entry.key)}
            {@const id = `${field}:${entry.key}`}
            <BreakdownRow
              share={entry.visits.length / entries[0]!.visits.length}
              value={entry.visits.length}
              expanded={expandedRow === id}
              onclick={() => toggle(id)}
              onhover={field === 'runway'
                ? (hovered) => (hoveredRow = hovered ? id : null)
                : undefined}
              onfocusvisible={field === 'runway'
                ? (focused) => (focusedRow = focused ? id : null)
                : undefined}
              highlighted={highlightedRow === id}
            >
              {#if labelKey && detailsFor}
                <BreakdownLabel
                  chartKey={labelKey}
                  entryKey={entry.label}
                  details={detailsFor(entry.label)}
                />
              {:else}
                <span class="min-w-0 truncate font-semibold">
                  {entry.label}
                </span>
              {/if}
              {#if entry.terminal}
                <span class="min-w-0 truncate text-muted-foreground">
                  Terminal {entry.terminal}
                </span>
              {/if}
            </BreakdownRow>
            {#if expandedRow === id}
              {@render flightList(id, flightsOf(entry.visits))}
            {/if}
          {/each}
          {#if hidden > 0}
            <button
              type="button"
              class="rounded px-2 py-1 text-[12.5px] text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring"
              onclick={({ currentTarget }) =>
                revealMore(
                  currentTarget,
                  () => (longLists = [...longLists, field]),
                )}
            >
              Show {hidden} more {pluralize(hidden, noun)}
            </button>
          {/if}
          {#if missing.length > 0}
            {@const id = `${field}:missing`}
            <BreakdownRow
              value={missing.length}
              expanded={expandedRow === id}
              onclick={() => toggle(id)}
            >
              <span class="text-muted-foreground">Not recorded</span>
            </BreakdownRow>
            {#if expandedRow === id}
              {@render flightList(id, flightsOf(missing))}
            {/if}
          {/if}
        </div>
      </section>
    {/if}
    {#if field === 'airline'}
      {@render punctualitySection()}
    {/if}
  {/each}

  {#if records.length > 0}
    <section class="mt-5" aria-label="Records">
      <h3 class="mb-1.5 text-[13px] font-semibold">Records</h3>
      <div class="space-y-0.5">
        {#each records as { label, flight, value } (label)}
          <BreakdownRow
            {value}
            onclick={onOpenFlight && (() => onOpenFlight(flight.id))}
          >
            <span class="shrink-0">{label}</span>
            <span class="min-w-0 truncate text-muted-foreground">
              {codeForAirport(flight.from) ?? '?'} – {codeForAirport(
                flight.to,
              ) ?? '?'}
            </span>
          </BreakdownRow>
        {/each}
      </div>
    </section>
  {/if}

  <section class="mt-5" aria-label="Flights">
    <h3 class="text-[13px] font-semibold">Flights</h3>
    {#if visits.length > 0}
      {@render flightList(`flights:${direction}`, flightsOf(visits))}
    {:else}
      <p class="mt-1.5 px-2 text-[13px] text-muted-foreground">No flights</p>
    {/if}
  </section>
</DrillDownSheet>
