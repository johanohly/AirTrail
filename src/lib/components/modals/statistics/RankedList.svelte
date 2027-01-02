<script lang="ts">
  import { createDetailsLookup, CHART_NOUNS } from './breakdown';
  import BreakdownLabel from './BreakdownLabel.svelte';
  import BreakdownRow from './BreakdownRow.svelte';
  import ShowAllButton from './ShowAllButton.svelte';

  import {
    FLIGHT_CHARTS,
    toBreakdown,
    type FlightChartKey,
  } from '#lib/stats/aggregations.ts';
  import type { FlightData } from '#lib/utils/index.ts';

  const VISIBLE_ROWS = 5;

  let {
    chartKey,
    flights,
    seatUserId,
    onOpen,
  }: {
    chartKey: FlightChartKey;
    flights: FlightData[];
    seatUserId?: string;
    onOpen: (key: FlightChartKey, entry?: string) => void;
  } = $props();

  const breakdown = $derived(
    toBreakdown(
      FLIGHT_CHARTS[chartKey].aggregate(flights, { userId: seatUserId }),
    ),
  );
  const visible = $derived(breakdown.entries.slice(0, VISIBLE_ROWS));
  const largest = $derived(breakdown.entries[0]?.value ?? 0);
  const detailsFor = $derived(
    createDetailsLookup(chartKey, flights, { userId: seatUserId }),
  );
</script>

<div class="min-w-0">
  <h4 class="mb-1.5 text-[13px] font-semibold">
    {FLIGHT_CHARTS[chartKey].title}
  </h4>
  <div class="space-y-0.5">
    {#each visible as { key, value } (key)}
      <BreakdownRow
        share={value / largest}
        {value}
        onclick={() => onOpen(chartKey, key)}
      >
        <BreakdownLabel {chartKey} entryKey={key} details={detailsFor(key)} />
      </BreakdownRow>
    {/each}
    {#if breakdown.missing > 0}
      <BreakdownRow
        value={breakdown.missing}
        onclick={() => onOpen(chartKey, 'No Data')}
      >
        <span class="text-muted-foreground">Not recorded</span>
      </BreakdownRow>
    {/if}
  </div>
  <!-- Every list of two or more links to its full page, which can also rank
       it by distance, even when the rows above already show every entry. -->
  {#if breakdown.entries.length > 1}
    <ShowAllButton onclick={() => onOpen(chartKey)}>
      All {breakdown.entries.length}
      {CHART_NOUNS[chartKey][1]}
    </ShowAllButton>
  {/if}
</div>
