<script lang="ts">
  import autoAnimate from '@formkit/auto-animate';
  import { createCombobox, melt } from '@melt-ui/svelte';
  import { CircleX, ChevronsUpDown } from '@o7/icon/lucide';
  import { fly } from 'svelte/transition';
  import type { SuperForm } from 'sveltekit-superforms';
  import { z } from 'zod';

  import { page } from '$app/state';
  import { hasClientPermission } from '#lib/authorization/permissions.ts';

  import { entitySearch } from './entity-search';

  import * as Form from '#lib/components/ui/form/index.ts';
  import { api } from '#lib/trpc/index.ts';
  import type { flightSchema } from '#lib/zod/flight.ts';
  import CreateAircraft from '#lib/components/modals/settings/pages/data-page/aircraft/CreateAircraft.svelte';
  import { aircraftSearchCache } from '#lib/utils/data/aircraft.ts';

  let {
    form,
  }: {
    form: SuperForm<z.infer<typeof flightSchema>>;
  } = $props();
  const { form: formData } = form;

  type FormAircraft = NonNullable<z.infer<typeof flightSchema>['aircraft']>;

  const {
    elements: { menu, input, option },
    states: { open, inputValue, touchedInput, selected },
  } = createCombobox<FormAircraft>({
    forceVisible: true,
    defaultSelected: $formData.aircraft
      ? {
          label: $formData.aircraft.name || 'Unknown Aircraft',
          value: $formData.aircraft,
        }
      : undefined,
    onSelectedChange: ({ next }) => {
      if (next?.value) {
        $formData.aircraft = next.value;
      } else {
        $formData.aircraft = null;
      }
      return next;
    },
  });

  // If the field is updated externally, update the selected value
  formData.subscribe(() => {
    if (
      $formData.aircraft?.id === $selected?.value.id ||
      (!$formData.aircraft && !$selected?.value)
    ) {
      return;
    }

    selected.set(
      $formData.aircraft
        ? {
            label: $formData.aircraft?.name || 'Unknown Aircraft',
            value: $formData.aircraft,
          }
        : undefined,
    );
  });

  $effect(() => {
    if (!$open) {
      $inputValue = $selected?.label ?? '';
    }
  });

  const search = entitySearch({
    states: { open, inputValue, touchedInput },
    query: (text) => api.autocomplete.aircraft.query(text),
    cache: aircraftSearchCache,
  });

  const isAdmin = $derived(
    hasClientPermission(page.data.authorization, 'data.aircraft.manage'),
  );

  let createAircraft = $state(false);
</script>

<Form.Field {form} name="aircraft" class="flex flex-col">
  <Form.Control>
    {#snippet children()}
      <Form.Label>Aircraft</Form.Label>
      <div class="relative">
        <input
          use:melt={$input}
          class="pr-16 border-input bg-background selection:bg-primary dark:bg-input/30 selection:text-primary-foreground ring-offset-background placeholder:text-muted-foreground shadow-xs flex h-9 w-full min-w-0 rounded-md border px-3 py-1 text-base outline-none transition-[color,box-shadow] disabled:cursor-not-allowed disabled:opacity-50 md:text-sm focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive"
          placeholder="Select aircraft"
        />
        {#if $open && $selected}
          <button
            transition:fly={{ duration: 200, x: 20 }}
            type="button"
            onclick={() => {
              $selected = undefined;
              $formData.aircraft = null;
              $inputValue = '';
            }}
            class="cursor-pointer absolute right-10 top-1/2 z-10 -translate-y-1/2 text-muted-foreground hover:text-foreground"
          >
            <CircleX size={16} />
          </button>
        {/if}
        <div
          class="absolute right-3 top-1/2 z-10 -translate-y-1/2 text-muted-foreground"
        >
          <ChevronsUpDown size={16} class="opacity-50" />
        </div>
      </div>
    {/snippet}
  </Form.Control>
  {#if $open}
    <ul
      class="pointer-events-auto z-5000 flex max-h-[300px] flex-col overflow-hidden rounded-lg"
      use:melt={$menu}
      transition:fly={{ duration: 150, y: -5 }}
    >
      <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
      <div
        use:autoAnimate
        class="flex max-h-full flex-col gap-1 overflow-y-auto bg-popover text-card-foreground"
        tabindex="0"
      >
        {#each $search.results as entry (entry.id)}
          <li
            use:melt={$option({
              value: entry,
              label: entry.name,
            })}
            class="relative cursor-pointer scroll-my-2 rounded-md p-2 dark:bg-dark-1 border data-highlighted:bg-zinc-300 dark:data-highlighted:bg-dark-2"
          >
            <div class="flex flex-col">
              <span class="truncate">{entry.name}</span>
              <span class="text-sm opacity-75">{entry.icao || 'No ICAO'}</span>
            </div>
          </li>
        {:else}
          {#if $search.loading || !$inputValue}
            <li
              class="relative cursor-pointer scroll-my-2 rounded-md p-2
        bg-popover dark:bg-dark-1 border"
            >
              {#if $search.loading}
                Loading aircraft...
              {:else}
                Start typing to search...
              {/if}
            </li>
          {:else if $search.failed}
            <li
              class="relative cursor-pointer scroll-my-2 rounded-md p-2
        bg-popover dark:bg-dark-1 border"
            >
              Search failed
            </li>
          {:else if isAdmin}
            <button
              onclick={() => {
                open.set(false);
                createAircraft = true;
              }}
              class="flex flex-col relative cursor-pointer scroll-my-2 rounded-md p-2
          bg-popover dark:bg-dark-1 border text-left"
            >
              <span>No results found</span>
              <span class="text-sm opacity-75">Create a new aircraft?</span>
            </button>
          {:else}
            <li
              class="relative cursor-pointer scroll-my-2 rounded-md p-2
          bg-popover dark:bg-dark-1 border"
            >
              No aircraft found
            </li>
          {/if}
        {/each}
      </div>
    </ul>
  {/if}
  <Form.FieldErrors />
</Form.Field>

{#if isAdmin}
  <CreateAircraft bind:open={createAircraft} withoutTrigger />
{/if}
