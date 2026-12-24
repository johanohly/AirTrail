<script lang="ts">
  import AirportStamp from '#lib/components/recap/passport/pages/AirportStamp.svelte';
  import {
    Modal,
    ModalBody,
    ModalHeader,
  } from '#lib/components/ui/modal/index.ts';
  import type { RecapYear } from '#lib/recap/types.ts';
  import { formatFlightDate } from '#lib/utils/preferences/index.ts';
  import type { Preferences } from '#lib/zod/user.ts';

  import type { PassportData } from './passport-design';
  import type { PassportAirport } from './passport-year';

  let {
    stop = $bindable(),
    data,
    recapYear,
    prefs,
  }: {
    stop: PassportAirport | null;
    data: PassportData;
    recapYear: RecapYear;
    prefs: Preferences;
  } = $props();

  // Stays filled in while the sheet slides away.
  let last = $state.raw<PassportAirport | null>(null);
  $effect(() => {
    if (stop) last = stop;
  });
  const airport = $derived(stop ?? last);
  const legs = $derived(
    recapYear.stops.find((p) => p.id === airport?.id)?.legs ?? [],
  );
</script>

<Modal
  bind:open={
    () => !!stop,
    (open) => {
      if (!open) stop = null;
    }
  }
  class="max-w-md"
>
  {#if airport}
    <ModalHeader>
      <div class="flex min-w-0 items-center gap-4">
        <svg
          viewBox="-108 -76 216 152"
          class="w-24 shrink-0"
          text-anchor="middle"
          aria-hidden="true"
        >
          <rect
            x="-108"
            y="-76"
            width="216"
            height="152"
            rx="16"
            fill="#fff6df"
          />
          <AirportStamp
            code={airport.code}
            country={airport.country}
            name={airport.countryName}
            year={data.year.label}
            index={data.year.stops.findIndex((p) => p.id === airport.id) % 6}
            first={airport.first}
          />
        </svg>
        <div class="min-w-0">
          <h2 class="break-words text-lg leading-tight font-medium text-pretty">
            {airport.city}, {airport.countryName}
          </h2>
          <p class="text-muted-foreground mt-1 text-sm">
            {airport.first ? 'New this year' : 'Familiar airport'}
            {#if airport.transit}
              · Changed planes only{/if}
          </p>
        </div>
      </div>
    </ModalHeader>
    <ModalBody>
      <h3 class="text-muted-foreground text-xs">
        {legs.length}
        {legs.length === 1 ? 'flight' : 'flights'} in {data.year.label}
      </h3>
      <ul class="divide-border mt-1 divide-y text-sm">
        {#each legs as leg (leg.id)}
          {@const flight = recapYear.flights[leg.i]!}
          <li class="flex items-baseline gap-3 py-2.5">
            <span class="text-muted-foreground shrink-0 tabular-nums">
              {formatFlightDate(
                flight.date!,
                flight.datePrecision ?? 'day',
                prefs,
                flight.from?.tz,
              )}
            </span>
            <span class="font-medium whitespace-nowrap">
              {leg.from?.code ?? '—'} → {leg.to?.code ?? '—'}
            </span>
            <span class="text-muted-foreground ml-auto truncate">
              {flight.aircraft?.name ??
                (leg.km === null ? '' : data.distance(leg.km))}
            </span>
          </li>
        {/each}
      </ul>
    </ModalBody>
  {/if}
</Modal>
