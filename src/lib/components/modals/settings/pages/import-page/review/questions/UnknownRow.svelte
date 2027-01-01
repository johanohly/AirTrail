<script lang="ts">
  import { Check, CircleAlert } from '@o7/icon/lucide';

  import type { ImportSession } from '../../import-session.svelte';

  import AircraftPicker from '#lib/components/form-fields/AircraftPicker.svelte';
  import AirlinePicker from '#lib/components/form-fields/AirlinePicker.svelte';
  import AirportPicker from '#lib/components/form-fields/AirportPicker.svelte';
  import {
    describeFlights,
    type UnknownCode,
  } from '#lib/import/review/open-questions.ts';
  import { cn } from '#lib/utils/index.ts';

  let {
    session,
    unknown,
    oncreate,
    class: className,
  }: {
    session: ImportSession;
    unknown: UnknownCode;
    /** Opens the form for a new one, for those who may add it. */
    oncreate: (() => void) | undefined;
    class?: string;
  } = $props();

  const NAMES = {
    airports: 'airport',
    airlines: 'airline',
    aircraft: 'aircraft',
  };
  const { kind, code, flights } = $derived(unknown);
  const isChosen = $derived(Object.hasOwn(session.mappings[kind], code));
  /** Another choice would no longer change anything. */
  const isSettled = $derived(
    flights.every((index) => session.run.saved.has(index)),
  );
  const picker = $derived({
    compact: true,
    placeholder: `Search for an ${NAMES[kind]}`,
    disabled: isSettled,
    onCreateNew: oncreate,
  });
</script>

<div
  class={cn(
    'grid items-start gap-x-4 gap-y-2 py-4 sm:grid-cols-[minmax(0,1fr)_17rem]',
    className,
  )}
  role="group"
  aria-label={code}
  inert={isSettled}
>
  <div class="flex items-start gap-3">
    {#if isChosen}
      <Check
        size={18}
        class="mt-0.5 shrink-0 text-green-600 dark:text-green-500"
      />
    {:else}
      <CircleAlert
        size={18}
        class="mt-0.5 shrink-0 text-amber-600 dark:text-amber-500"
      />
    {/if}
    <div class="min-w-0">
      <p class="text-sm font-medium [overflow-wrap:anywhere]">
        {isChosen ? `${code} is found` : `Which ${NAMES[kind]} is ${code}?`}
      </p>
      <p class="text-xs tabular-nums text-muted-foreground">
        {describeFlights(
          flights.map((index) => session.unanswered.flights[index]!),
        )}
      </p>
    </div>
  </div>
  {#if kind === 'airports'}
    <AirportPicker
      {...picker}
      onchange={(airport) => session.answer(kind, code, airport)}
    />
  {:else if kind === 'airlines'}
    <AirlinePicker
      {...picker}
      onchange={(airline) => session.answer(kind, code, airline)}
    />
  {:else}
    <AircraftPicker
      {...picker}
      onchange={(aircraft) => session.answer(kind, code, aircraft)}
    />
  {/if}
</div>
