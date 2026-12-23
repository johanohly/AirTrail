<script lang="ts">
  import type { Year } from '#lib/recap/data.ts';
  import { formatFlightDate } from '#lib/utils/preferences/index.ts';
  import type { Preferences } from '#lib/zod/user.ts';
  import type { Stop } from './data';
  import type { BookData } from './art';
  import Stamp from './Stamp.svelte';

  import {
    Modal,
    ModalBody,
    ModalHeader,
  } from '#lib/components/ui/modal/index.ts';

  let {
    stop = $bindable(),
    data,
    log,
    prefs,
  }: {
    stop: Stop | null;
    data: BookData;
    log: Year;
    prefs: Preferences;
  } = $props();

  // Stays filled in while the sheet slides away.
  let last = $state.raw<Stop | null>(null);
  $effect(() => {
    if (stop) last = stop;
  });
  const s = $derived(stop ?? last);
  const legs = $derived(log.stops.find((p) => p.id === s?.id)?.legs ?? []);
</script>

<Modal
  bind:open={() => !!stop, (open) => !open && (stop = null)}
  class="max-w-md"
>
  {#if s}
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
          <Stamp
            code={s.code}
            country={s.country}
            name={s.countryName}
            year={data.year.label}
            i={data.year.stops.findIndex((p) => p.id === s.id) % 6}
            first={s.first}
          />
        </svg>
        <div class="min-w-0">
          <h2 class="break-words text-lg leading-tight font-medium text-pretty">
            {s.city}, {s.countryName}
          </h2>
          <p class="text-muted-foreground mt-1 text-sm">
            {s.first ? 'New this year' : 'Familiar airport'}
            {#if s.transit}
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
        {#each legs as l (l.id)}
          {@const flight = log.flights[l.i]!}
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
              {l.from?.code ?? '—'} → {l.to?.code ?? '—'}
            </span>
            <span class="text-muted-foreground ml-auto truncate">
              {flight.aircraft?.name ??
                (l.km === null ? '' : data.distance(l.km))}
            </span>
          </li>
        {/each}
      </ul>
    </ModalBody>
  {/if}
</Modal>
