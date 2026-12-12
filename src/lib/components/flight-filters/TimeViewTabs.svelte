<script lang="ts">
  import * as Tabs from '$lib/components/ui/tabs';
  import {
    FLIGHT_TIME_VIEW_COPY,
    FLIGHT_TIME_VIEWS,
    isFlightTimeView,
  } from '$lib/flight-time-view';
  import { flightTimeViewState, setFlightTimeView } from '$lib/state.svelte';

  let { class: className }: { class?: string } = $props();
</script>

<Tabs.Root
  class={className}
  value={flightTimeViewState.current}
  onValueChange={(value) => {
    if (isFlightTimeView(value)) setFlightTimeView(value);
  }}
>
  <Tabs.List class="h-8 w-full" aria-label="Flights to show">
    {#each FLIGHT_TIME_VIEWS as view (view)}
      <Tabs.Trigger value={view} class="px-3">
        {FLIGHT_TIME_VIEW_COPY[view].tab}
      </Tabs.Trigger>
    {/each}
  </Tabs.List>
</Tabs.Root>
