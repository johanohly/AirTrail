<script lang="ts">
  import type { PassportData } from '#lib/components/recap/passport/passport-design.ts';
  import type { PassportAirport } from '#lib/components/recap/passport/passport-year.ts';

  import CaptionedStamp from './CaptionedStamp.svelte';
  import PageFrame from './PageFrame.svelte';
  import { stampPositions } from './stamp-layout';

  const {
    data,
    stops,
    h,
    no,
    left,
    share = false,
    without = [],
  }: {
    data: PassportData;
    stops: PassportAirport[];
    h: number;
    no: number | null;
    left: boolean;
    share?: boolean;
    without?: number[];
  } = $props();
</script>

<PageFrame {data} {h} {no} {left} {share} title="Stamps">
  {#snippet children(b)}
    {@const slots = stampPositions(stops.length, b)}
    {#each stops as stop, i (stop.id)}
      {#if !without.includes(stop.id)}
        <CaptionedStamp
          {stop}
          index={i}
          year={data.year.label}
          position={slots[i]!}
        />
      {/if}
    {/each}
  {/snippet}
</PageFrame>
