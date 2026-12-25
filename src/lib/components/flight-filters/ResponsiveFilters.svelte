<script lang="ts">
  import { Funnel } from '@o7/icon/lucide';

  import Filters from './Filters.svelte';
  import MobileFiltersModal from './MobileFiltersModal.svelte';

  import type { TempFilters } from '#lib/flight/drill-down-filters.ts';
  import type { FlightFilters } from '#lib/components/flight-filters/types.ts';
  import { hasFlightFilters } from '#lib/components/flight-filters/model.ts';
  import { Button } from '#lib/components/ui/button/index.ts';
  import { isMediumScreen } from '#lib/utils/size.ts';
  import type { FlightData } from '#lib/utils/index.ts';

  let {
    flights,
    filters = $bindable(),
    tempFilters = $bindable(),
    hasTempFilters = false,
  }: {
    flights: FlightData[];
    filters: FlightFilters;
    tempFilters?: TempFilters;
    hasTempFilters?: boolean;
  } = $props();

  let drawerOpen = $state(false);

  const filtersApplied = $derived(hasTempFilters || hasFlightFilters(filters));
</script>

{#if $isMediumScreen}
  <Filters {flights} bind:filters bind:tempFilters {hasTempFilters} />
{:else}
  <span class="relative inline-flex">
    <Button
      variant="outline"
      size="sm"
      class="gap-2"
      disabled={flights.length === 0}
      onclick={() => (drawerOpen = true)}
    >
      <Funnel size={16} />
      Filters
    </Button>
    {#if filtersApplied}
      <span
        aria-hidden="true"
        class="pointer-events-none absolute -right-1 -top-1 size-2.5 rounded-full bg-blue-500 ring-2 ring-background"
      ></span>
    {/if}
  </span>

  <MobileFiltersModal
    bind:open={drawerOpen}
    {flights}
    bind:filters
    bind:tempFilters
    {hasTempFilters}
  />
{/if}
