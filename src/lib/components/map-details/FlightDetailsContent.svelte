<script lang="ts">
  import { closeMapDetails, mapDetailsState } from '#lib/state.svelte.ts';

  import FlightDetailsActions from './FlightDetailsActions.svelte';
  import FlightDetailsBody from './FlightDetailsBody.svelte';
  import FlightDetailsHeader from './FlightDetailsHeader.svelte';
  import MapDetailsFrame from './MapDetailsFrame.svelte';
  import type { useFlightDetails } from './useFlightDetails.svelte';

  let {
    details,
    seatUserId,
    hasTrack,
  }: {
    details: ReturnType<typeof useFlightDetails>;
    seatUserId?: string;
    hasTrack: boolean;
  } = $props();
</script>

{#snippet header()}
  {#if details.flight}
    <FlightDetailsHeader
      flight={details.flight}
      onShowRoute={details.showRoute}
    />
  {/if}
{/snippet}

{#snippet actions()}
  {#if details.flight}
    <FlightDetailsActions {hasTrack} />
  {/if}
{/snippet}

<MapDetailsFrame
  open={!!details.flight}
  {header}
  {actions}
  onOpenChange={(v) => {
    if (!v && mapDetailsState.selection?.type === 'flight') {
      closeMapDetails();
    }
  }}
>
  {#if details.flight}
    <FlightDetailsBody
      flight={details.flight}
      prefs={details.prefs}
      milestones={details.milestones}
      {seatUserId}
      onShowInList={details.showInList}
    />
  {/if}
</MapDetailsFrame>
