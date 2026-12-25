<script lang="ts">
  import type { Snippet } from 'svelte';

  import { HelpTooltip } from '#lib/components/ui/tooltip/index.ts';
  import type { Airport } from '#lib/db/types.ts';
  import { codeForAirport } from '#lib/stats/aggregations.ts';
  import {
    distanceRecords,
    durationRecords,
    latitudeRecords,
    speedRecords,
    timeZoneRecord,
  } from '#lib/stats/records.ts';
  import type { FlightData } from '#lib/utils/index.ts';
  import { Duration } from '#lib/utils/datetime/index.ts';
  import {
    formatDistance,
    formatFlightDate,
    formatSpeed,
  } from '#lib/utils/preferences/index.ts';
  import { getViewerPreferences } from '#lib/utils/preferences/viewer.ts';

  let {
    flights,
    onOpenFlight,
    onOpenAirport,
  }: {
    flights: FlightData[];
    onOpenFlight?: (flightId: number) => void;
    onOpenAirport?: (airportId: number) => void;
  } = $props();

  const prefs = $derived(getViewerPreferences());

  const byDistance = $derived(distanceRecords(flights));
  const byDuration = $derived(durationRecords(flights));
  const bySpeed = $derived(speedRecords(flights));
  const speedHelp = $derived(
    bySpeed.basis === 'air'
      ? 'Average speed from takeoff to landing. Only flights with both actual times are compared.'
      : 'Average speed from gate to gate, including taxiing, as no flight here has both an actual takeoff and landing time. Add them to see the speed in the air.',
  );
  const byLatitude = $derived(latitudeRecords(flights));
  const byZones = $derived(timeZoneRecord(flights));

  const formatDuration = (seconds: number) =>
    Duration.fromSeconds(seconds).toString(true);
  const formatLatitude = (latitude: number) =>
    `${Math.abs(latitude).toFixed(1)}°${latitude >= 0 ? 'N' : 'S'}`;
  const formatZones = (zones: number) =>
    `${zones % 1 ? zones.toFixed(1) : zones} crossed`;
  const routeLabel = (flight: FlightData) =>
    [codeForAirport(flight.from), codeForAirport(flight.to)]
      .filter(Boolean)
      .join(' – ') || 'Unknown route';
  const withFlightDetail = (flight: FlightData, value: string) =>
    [
      value,
      flight.flightNumber,
      flight.date && formatFlightDate(flight.date, flight.datePrecision, prefs),
    ]
      .filter(Boolean)
      .join(' · ');
</script>

{#snippet flag(country: string | null | undefined)}
  {#if country}
    <img
      src="https://flagcdn.com/{country.toLowerCase()}.svg"
      alt=""
      title={country.toUpperCase()}
      class="h-3.5 w-[21px] shrink-0 rounded-[2px] object-cover shadow-xs"
      loading="lazy"
      decoding="async"
    />
  {/if}
{/snippet}

{#snippet card(
  label: string,
  headline: Snippet,
  detail: string,
  onclick: (() => void) | undefined,
  help?: string,
)}
  {#snippet content()}
    <div class="text-[13px] text-muted-foreground">{label}</div>
    <div
      class="mt-0.5 flex items-center gap-2 whitespace-nowrap text-xl font-bold tracking-tight lg:text-[26px]"
    >
      {@render headline()}
    </div>
    <div class="truncate text-[13px] text-muted-foreground">{detail}</div>
  {/snippet}
  <div class="relative min-w-0">
    {#if onclick}
      <button
        type="button"
        class="-mx-2 block w-[calc(100%+1rem)] rounded px-2 py-1 text-left outline-none transition-colors hover:bg-hover focus-visible:ring-1 focus-visible:ring-ring"
        {onclick}
      >
        {@render content()}
      </button>
    {:else}
      {@render content()}
    {/if}
    {#if help}
      <!-- Beside the label, but outside the card's button, which can't hold
           another. The hidden label keeps its place. -->
      <div
        class={[
          'pointer-events-none absolute left-0 flex items-center gap-1 text-[13px]',
          onclick ? 'top-1' : 'top-0',
        ]}
      >
        <span class="invisible" aria-hidden="true">{label}</span>
        <span class="pointer-events-auto flex">
          <HelpTooltip text={help} />
        </span>
      </div>
    {/if}
  </div>
{/snippet}

{#snippet flightCard(
  label: string,
  flight: FlightData,
  detail: string,
  help?: string,
)}
  {#snippet headline()}
    {@render flag(flight.from?.country)}
    {@render flag(flight.to?.country)}
    <span class="truncate">{routeLabel(flight)}</span>
  {/snippet}
  {@render card(
    label,
    headline,
    detail,
    onOpenFlight && (() => onOpenFlight(flight.id)),
    help,
  )}
{/snippet}

{#snippet airportCard(label: string, airport: Airport)}
  {#snippet headline()}
    {@render flag(airport.country)}
    <span class="truncate">{codeForAirport(airport)}</span>
  {/snippet}
  {@render card(
    label,
    headline,
    `${airport.municipality || airport.name} · ${formatLatitude(airport.lat)}`,
    onOpenAirport && (() => onOpenAirport(airport.id)),
  )}
{/snippet}

<div class="grid gap-x-7 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
  {#if byDistance.highest}
    {@render flightCard(
      'Longest route',
      byDistance.highest.flight,
      formatDistance(byDistance.highest.value, prefs),
    )}
  {/if}
  {#if byDuration.highest}
    {@render flightCard(
      'Longest flight',
      byDuration.highest.flight,
      withFlightDetail(
        byDuration.highest.flight,
        formatDuration(byDuration.highest.value),
      ),
    )}
  {/if}
  {#if bySpeed.highest}
    {@render flightCard(
      'Fastest flight',
      bySpeed.highest.flight,
      withFlightDetail(
        bySpeed.highest.flight,
        formatSpeed(bySpeed.highest.value, prefs),
      ),
      speedHelp,
    )}
  {/if}
  {#if byDistance.lowest}
    {@render flightCard(
      'Shortest route',
      byDistance.lowest.flight,
      formatDistance(byDistance.lowest.value, prefs),
    )}
  {/if}
  {#if byDuration.lowest}
    {@render flightCard(
      'Shortest flight',
      byDuration.lowest.flight,
      withFlightDetail(
        byDuration.lowest.flight,
        formatDuration(byDuration.lowest.value),
      ),
    )}
  {/if}
  {#if bySpeed.lowest}
    {@render flightCard(
      'Slowest flight',
      bySpeed.lowest.flight,
      withFlightDetail(
        bySpeed.lowest.flight,
        formatSpeed(bySpeed.lowest.value, prefs),
      ),
      speedHelp,
    )}
  {/if}
  {#if byLatitude.north}
    {@render airportCard('Northernmost airport', byLatitude.north)}
  {/if}
  {#if byLatitude.south}
    {@render airportCard('Southernmost airport', byLatitude.south)}
  {/if}
  {#if byZones}
    {@render flightCard(
      'Most time zones',
      byZones.flight,
      formatZones(byZones.value),
    )}
  {/if}
</div>
