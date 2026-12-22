<script lang="ts">
  import { List } from '@o7/icon/lucide';

  import AircraftPhotoCard from './AircraftPhotoCard.svelte';
  import FlightMilestones from './FlightMilestones.svelte';
  import type { FlightMilestone } from './flight-milestones';

  import { Button } from '#lib/components/ui/button/index.ts';
  import { appConfig } from '#lib/state.svelte.ts';
  import { formatAircraft } from '#lib/utils/data/aircraft.ts';
  import {
    formatSeatForUser,
    getFlightPassengerLabel,
    toTitleCase,
    type FlightData,
  } from '#lib/utils/index.ts';
  import type { FlightPassenger } from '#lib/db/types.ts';
  import { averageSpeedKmh } from '#lib/stats/records.ts';
  import { Duration } from '#lib/utils/datetime/index.ts';
  import {
    convertDistance,
    distanceUnitLabel,
    formatSpeed,
  } from '#lib/utils/preferences/index.ts';
  import type { Preferences } from '#lib/zod/user.ts';
  import { flightReasonLabel } from '#lib/utils/flight-reasons.ts';

  let {
    flight,
    prefs,
    milestones = [],
    seatUserId,
    onShowInList,
  }: {
    flight: FlightData;
    prefs: Preferences;
    milestones?: FlightMilestone[];
    seatUserId?: string;
    onShowInList: () => void;
  } = $props();

  const distanceLabel = $derived(
    typeof flight.distance === 'number'
      ? `${Math.round(convertDistance(flight.distance, prefs))} ${distanceUnitLabel(prefs)}`
      : null,
  );

  const durationLabel = $derived(
    flight.duration ? Duration.fromSeconds(flight.duration).toString() : null,
  );

  const avgSpeedLabel = $derived.by(() => {
    const speed = averageSpeedKmh(flight);
    return speed === null ? null : formatSpeed(speed, prefs);
  });

  const seatLabel = $derived(formatSeatForUser(flight, seatUserId));

  const seatDescriptor = (passenger: FlightPassenger) => {
    const t = (s: string) => toTitleCase(s);
    if (passenger.seat && passenger.seatNumber && passenger.seatClass) {
      return `${t(passenger.seatClass)} · ${passenger.seat} ${passenger.seatNumber}`;
    }
    if (passenger.seat && passenger.seatNumber)
      return `${passenger.seat} ${passenger.seatNumber}`;
    if (passenger.seat && passenger.seatClass)
      return `${t(passenger.seatClass)} · ${passenger.seat}`;
    if (passenger.seatNumber) return passenger.seatNumber;
    if (passenger.seatClass) return t(passenger.seatClass);
    if (passenger.seat) return t(passenger.seat);
    return null;
  };

  const passengers = $derived(
    flight.passengers
      .map((passenger) => ({
        name: getFlightPassengerLabel(passenger),
        seat: seatDescriptor(passenger),
        reason: passenger.flightReason
          ? flightReasonLabel(passenger.flightReason)
          : null,
      }))
      .filter(
        (
          p,
        ): p is { name: string; seat: string | null; reason: string | null } =>
          !!p.name,
      ),
  );

  const airportDetailsLabel = (
    terminal: string | null,
    gate: string | null,
    runway: string | null,
  ) => {
    const parts: string[] = [];
    if (terminal) parts.push(`Terminal ${terminal}`);
    if (gate) parts.push(`Gate ${gate}`);
    if (runway) parts.push(`Runway ${runway}`);
    return parts.length ? parts.join(' · ') : null;
  };

  const departureDetails = $derived(
    airportDetailsLabel(
      flight.departureTerminal,
      flight.departureGate,
      flight.departureRunway,
    ),
  );
  const arrivalDetails = $derived(
    airportDetailsLabel(
      flight.arrivalTerminal,
      flight.arrivalGate,
      flight.arrivalRunway,
    ),
  );

  // Says why a flight's distance differs from its route's.
  const distanceHint = $derived(
    flight.distanceSource === 'track' ? 'flown' : undefined,
  );

  type Row = { label: string; value: string; hint?: string };
  const rows = $derived.by(() => {
    const r: Row[] = [];
    if (flight.airline?.name)
      r.push({ label: 'Airline', value: flight.airline.name });
    if (flight.aircraft || flight.aircraftReg)
      r.push({ label: 'Aircraft', value: formatAircraft(flight) });
    if (distanceLabel)
      r.push({ label: 'Distance', value: distanceLabel, hint: distanceHint });
    if (durationLabel) r.push({ label: 'Duration', value: durationLabel });
    if (avgSpeedLabel) r.push({ label: 'Avg. speed', value: avgSpeedLabel });
    if (seatLabel) r.push({ label: 'Seat', value: seatLabel });
    if (departureDetails)
      r.push({ label: 'Departure', value: departureDetails });
    if (arrivalDetails) r.push({ label: 'Arrival', value: arrivalDetails });
    return r;
  });
</script>

<section class="flex flex-col gap-3 px-4 py-4">
  {#if flight.aircraftReg && appConfig.config?.integrations?.aircraftPhotosEnabled}
    <AircraftPhotoCard reg={flight.aircraftReg} />
  {/if}
  {#if rows.length}
    <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
      {#each rows as row (row.label)}
        <dt class="text-muted-foreground">{row.label}</dt>
        <dd class="text-right font-medium tabular-nums">
          {#if row.hint}
            <span class="font-normal text-muted-foreground">{row.hint}</span>
          {/if}
          {row.value}
        </dd>
      {/each}
    </dl>
  {/if}

  <FlightMilestones {milestones} />

  {#if passengers.length}
    <div class="flex flex-col gap-1.5">
      <p class="text-xs tracking-wider text-muted-foreground uppercase">
        Passengers
      </p>
      <div class="flex flex-wrap gap-1.5">
        {#each passengers as passenger, i (i)}
          <span
            class="flex items-center gap-1.5 rounded-full border border-border/60 bg-background/40 px-2 py-0.5 text-xs"
          >
            {passenger.name}
            {#if passenger.seat}
              <span class="text-muted-foreground tabular-nums">
                {passenger.seat}
              </span>
            {/if}
            {#if passenger.reason}
              <span class="text-muted-foreground">· {passenger.reason}</span>
            {/if}
          </span>
        {/each}
      </div>
    </div>
  {/if}

  {#if flight.note}
    <div class="flex flex-col gap-1.5">
      <p class="text-xs tracking-wider text-muted-foreground uppercase">Note</p>
      <p class="text-sm whitespace-pre-wrap text-muted-foreground">
        {flight.note}
      </p>
    </div>
  {/if}

  {#if !rows.length && !passengers.length && !flight.note}
    <p class="py-1 text-sm text-muted-foreground">
      No additional details for this flight.
    </p>
  {/if}
</section>

<section class="px-4 py-3">
  <Button
    variant="ghost"
    size="sm"
    class="w-full justify-center gap-2 text-muted-foreground hover:text-foreground"
    onclick={onShowInList}
  >
    <List size={16} />
    Open list
  </Button>
</section>
