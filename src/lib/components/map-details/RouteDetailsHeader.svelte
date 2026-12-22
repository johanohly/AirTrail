<script lang="ts">
  import { ChevronRight } from '@o7/icon/lucide';

  import { openAirportDetails } from '#lib/state.svelte.ts';
  import { timeDifferenceLabel } from '#lib/utils/datetime/index.ts';
  import type { FlightData } from '#lib/utils/index.ts';
  import {
    distanceUnitLabel,
    formatCompactDateWithWeekday,
    formatTime,
  } from '#lib/utils/preferences/index.ts';
  import type { Preferences } from '#lib/zod/user.ts';

  type RouteAirport = NonNullable<FlightData['from']>;

  let {
    routeAirports,
    prefs,
    now,
    distance,
  }: {
    routeAirports: { from: RouteAirport; to: RouteAirport };
    prefs: Preferences;
    now: Date;
    distance: number | null;
  } = $props();

  const airportCode = (airport: RouteAirport) => airport.iata ?? airport.icao;
  const airportPlace = (airport: RouteAirport) =>
    airport.municipality ?? airport.name;

  const localTimeLabel = (timeZone: string) => {
    try {
      return formatTime(now, prefs, timeZone);
    } catch {
      return formatTime(now, prefs, 'UTC');
    }
  };

  const localDateLabel = (timeZone: string) => {
    try {
      return formatCompactDateWithWeekday(now, timeZone);
    } catch {
      return formatCompactDateWithWeekday(now, 'UTC');
    }
  };

  const offsetLabel = (timeZone: string) => {
    try {
      const parts = new Intl.DateTimeFormat('en-US', {
        timeZone,
        timeZoneName: 'shortOffset',
      }).formatToParts(now);
      const tzn = parts.find((p) => p.type === 'timeZoneName')?.value ?? 'UTC';
      return tzn.replace(/^GMT/, 'UTC').replace(/^UTC$/, 'UTC+0');
    } catch {
      return 'UTC+0';
    }
  };

  const routeTimeDeltaLabel = $derived.by(() => {
    const difference = timeDifferenceLabel(
      routeAirports.to.tz ?? 'UTC',
      routeAirports.from.tz ?? 'UTC',
      now,
    );
    return difference
      ? `${airportCode(routeAirports.to)} ${difference}`
      : 'same local time';
  });
</script>

{#snippet routeStop(airport: RouteAirport)}
  {@const timeZone = airport.tz ?? 'UTC'}
  <button
    type="button"
    class="group w-full rounded-lg px-2 py-2 text-left transition-colors hover:bg-background/55 focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none"
    onclick={() => openAirportDetails(airport.id)}
    aria-label="Open details for {airport.name}"
  >
    <p class="truncate text-sm font-medium text-muted-foreground">
      {airportPlace(airport)} · {airport.name}
    </p>
    <div class="mt-1.5 grid grid-cols-[1fr_auto] items-center gap-3">
      <div class="flex min-w-0 items-center gap-2 leading-none">
        <img
          src="https://flagcdn.com/{airport.country.toLowerCase()}.svg"
          alt={airport.country}
          class="h-6 w-9 shrink-0 rounded object-cover shadow-sm"
        />
        <span
          class="text-4xl leading-none font-semibold tracking-tight text-foreground"
        >
          {airportCode(airport)}
        </span>
        <ChevronRight
          size={18}
          class="shrink-0 text-muted-foreground/70 transition-transform group-hover:translate-x-0.5 group-hover:text-foreground"
        />
      </div>
      <div class="text-right">
        <p
          class="text-2xl leading-none font-semibold tracking-tight tabular-nums"
        >
          {localTimeLabel(timeZone)}
        </p>
        <p class="mt-1 text-[11px] text-muted-foreground tabular-nums">
          {localDateLabel(timeZone)} · {offsetLabel(timeZone)}
        </p>
      </div>
    </div>
  </button>
{/snippet}

<div class="px-3 py-3">
  {@render routeStop(routeAirports.from)}

  <div
    class="grid grid-cols-[1fr_auto_1fr] items-center gap-3 px-2 py-1.5 text-[11px] text-muted-foreground"
  >
    <div class="h-px bg-border/60"></div>
    <div class="flex items-center gap-2 tabular-nums">
      {#if distance !== null}
        <span>{distance} {distanceUnitLabel(prefs)}</span>
        <span aria-hidden="true">·</span>
      {/if}
      <span>{routeTimeDeltaLabel}</span>
    </div>
    <div class="h-px bg-border/60"></div>
  </div>

  {@render routeStop(routeAirports.to)}
</div>
