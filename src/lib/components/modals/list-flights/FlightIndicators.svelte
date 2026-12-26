<script lang="ts">
  import {
    Clock,
    Route,
    SlidersHorizontal,
    StickyNote,
    Users,
  } from '@o7/icon/lucide';

  import type {
    FlightIndicator,
    FlightIndicatorKey,
  } from './flight-indicators';

  import * as Tooltip from '#lib/components/ui/tooltip/index.ts';

  let { indicators }: { indicators: FlightIndicator[] } = $props();

  const icons: Record<FlightIndicatorKey, typeof Route> = {
    track: Route,
    actualTimes: Clock,
    passengers: Users,
    note: StickyNote,
    customFields: SlidersHorizontal,
  };
</script>

{#snippet indicatorIcon(indicator: FlightIndicator)}
  {@const Icon = icons[indicator.key]}
  <Icon size={16} aria-hidden="true" />
{/snippet}

{#if indicators.length}
  <div class="flex items-center gap-1.5 text-muted-foreground">
    {#each indicators as indicator (indicator.key)}
      <Tooltip.Root disableHoverableContent>
        <Tooltip.Trigger
          aria-label={indicator.label}
          class="inline-flex rounded-sm focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none"
        >
          {@render indicatorIcon(indicator)}
        </Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Content
            class="max-w-[min(20rem,var(--bits-tooltip-content-available-width))] whitespace-normal break-words"
          >
            {#if indicator.lines?.length}
              <ul class="grid gap-0.5">
                {#each indicator.lines as line, index (index)}
                  <li>{line}</li>
                {/each}
              </ul>
            {:else}
              {indicator.label}
            {/if}
          </Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
    {/each}
  </div>
{/if}
