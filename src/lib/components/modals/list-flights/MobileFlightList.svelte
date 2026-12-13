<script
  lang="ts"
  generics="Flight extends FlightData & { passengerLabels?: string[] }"
>
  import type { FlightListBlock } from './flight-list-groups';
  import type { FlightListWindow } from './flight-list-window.svelte';
  import FlightCard from './FlightCard.svelte';
  import PastFlightsDivider from './PastFlightsDivider.svelte';
  import SwipeableFlightRow from './SwipeableFlightRow.svelte';

  import type { FlightData } from '#lib/utils/index.ts';
  import type {
    MoveDirection,
    MoveOptions,
  } from '#lib/utils/data/flight-order.ts';
  import { cn } from '#lib/utils/index.ts';

  let {
    listWindow,
    selecting = false,
    selectedFlights = $bindable<number[]>([]),
    onEdit,
    onDelete,
    canUpdateFlight = () => true,
    canDeleteFlight = () => true,
    onShowOnMap,
    moveOptions,
    onMove,
    readonly = false,
  }: {
    listWindow: FlightListWindow<FlightListBlock<Flight>>;
    selecting?: boolean;
    selectedFlights?: number[];
    onEdit?: (flight: FlightData) => void;
    onDelete?: (flight: FlightData) => void;
    canUpdateFlight?: (flight: FlightData) => boolean;
    canDeleteFlight?: (flight: FlightData) => boolean;
    onShowOnMap?: (flight: FlightData) => void;
    moveOptions?: Map<number, MoveOptions>;
    onMove?: (flight: FlightData, direction: MoveDirection) => void;
    readonly?: boolean;
  } = $props();

  // Store refs to SwipeableFlightRow components for resetting
  let swipeableRefs: Record<number, SwipeableFlightRow | undefined> = $state(
    {},
  );

  // Expose a method to reset all swipeable rows
  export const resetAllRows = () => {
    Object.values(swipeableRefs).forEach((ref) => ref?.reset?.());
  };

  const toggleSelection = (flightId: number) => {
    if (selectedFlights.includes(flightId)) {
      selectedFlights = selectedFlights.filter((id) => id !== flightId);
    } else {
      selectedFlights = [...selectedFlights, flightId];
    }
  };
</script>

<div class="flex flex-col outline-none" tabindex="-1" use:listWindow.attach>
  <div style:height="{listWindow.padTop}px" aria-hidden="true"></div>
  {#each listWindow.visible as group (group.key)}
    <div use:listWindow.measure={group.key}>
      <!-- Separators sit between groups, outside the swipeable rows so they
           keep their own stacking context. Legs connected by a layover are
           not separated at all. -->
      {#if group.startsPastSection}
        <PastFlightsDivider />
      {:else if group.index > 0}
        <div class="relative z-10 h-px bg-border"></div>
      {/if}
      {#each group.flights as flight (flight.id)}
        {@const isSelected =
          !readonly && selecting && selectedFlights.includes(flight.id)}
        {@const moves =
          readonly || !canUpdateFlight(flight)
            ? undefined
            : moveOptions?.get(flight.id)}
        <div id="flight-list-row-{flight.id}" class="isolate scroll-mt-24">
          <SwipeableFlightRow
            bind:this={swipeableRefs[flight.id]}
            disabled={selecting || readonly}
            onEdit={readonly || !canUpdateFlight(flight)
              ? undefined
              : () => onEdit?.(flight)}
            onDelete={readonly || !canDeleteFlight(flight)
              ? undefined
              : () => onDelete?.(flight)}
            onShowOnMap={readonly || !onShowOnMap || !flight.from || !flight.to
              ? undefined
              : () => onShowOnMap?.(flight)}
            onMoveLater={moves?.later
              ? () => onMove?.(flight, 'later')
              : undefined}
            onMoveEarlier={moves?.earlier
              ? () => onMove?.(flight, 'earlier')
              : undefined}
          >
            {#snippet children({ isInteracting })}
              <button
                type="button"
                class={cn(
                  'w-full px-4 py-4 transition-colors',
                  isSelected
                    ? 'bg-destructive/10 hover:bg-destructive/15'
                    : !isInteracting && 'hover:bg-hover active:bg-hover',
                )}
                onclick={() => {
                  if (!readonly && selecting) {
                    toggleSelection(flight.id);
                  }
                }}
              >
                <FlightCard {flight} passengerLabels={flight.passengerLabels} />
              </button>
            {/snippet}
          </SwipeableFlightRow>
        </div>
      {/each}
    </div>
  {/each}
  <div style:height="{listWindow.padBottom}px" aria-hidden="true"></div>
</div>
