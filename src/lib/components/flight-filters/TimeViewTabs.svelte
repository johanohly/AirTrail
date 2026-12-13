<script lang="ts">
  import * as Tabs from '#lib/components/ui/tabs/index.ts';
  import {
    FLIGHT_TIME_VIEW_COPY,
    FLIGHT_TIME_VIEWS,
    isFlightTimeView,
  } from '#lib/flight-time-view.ts';
  import { flightTimeViewState, setFlightTimeView } from '#lib/state.svelte.ts';
  import { cn } from '#lib/utils/index.ts';

  let {
    class: className,
    listClass,
    triggerClass,
  }: { class?: string; listClass?: string; triggerClass?: string } = $props();
</script>

<Tabs.Root
  class={className}
  value={flightTimeViewState.current}
  onValueChange={(value) => {
    if (isFlightTimeView(value)) setFlightTimeView(value);
  }}
>
  <Tabs.List class={cn('h-8 w-full', listClass)} aria-label="Flights to show">
    {#each FLIGHT_TIME_VIEWS as view (view)}
      <Tabs.Trigger value={view} class={cn('px-3', triggerClass)}>
        {FLIGHT_TIME_VIEW_COPY[view].tab}
      </Tabs.Trigger>
    {/each}
  </Tabs.List>
</Tabs.Root>
