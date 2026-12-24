<script lang="ts">
  import type { Stop } from './data';
  import type { BookData } from './art';
  import Paper from './Paper.svelte';
  import { stampSlots } from './slots';
  import StampMark from './StampMark.svelte';

  const {
    data,
    stops,
    h,
    no,
    left,
    share = false,
    without = [],
  }: {
    data: BookData;
    stops: Stop[];
    h: number;
    no: number | null;
    left: boolean;
    share?: boolean;
    without?: number[];
  } = $props();
</script>

<Paper {data} {h} {no} {left} {share} title="Stamps">
  {#snippet children(b)}
    {@const slots = stampSlots(stops.length, b)}
    {#each stops as stop, i (stop.id)}
      {#if !without.includes(stop.id)}
        <StampMark {stop} {i} year={data.year.label} at={slots[i]!} />
      {/if}
    {/each}
  {/snippet}
</Paper>
