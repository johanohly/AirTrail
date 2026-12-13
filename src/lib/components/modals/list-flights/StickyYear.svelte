<script lang="ts">
  import { ChevronsUpDown } from '@o7/icon/lucide';

  import {
    describeListYear,
    formatListYear,
    type FlightListYearSummary,
  } from './flight-list-groups';

  import { Button } from '#lib/components/ui/button/index.ts';
  import * as Popover from '#lib/components/ui/popover/index.ts';
  import { LabelledSeparator } from '#lib/components/ui/separator/index.ts';
  import { cn } from '#lib/utils/index.ts';

  let {
    years,
    current,
    visible,
    onJump,
  }: {
    years: FlightListYearSummary[];
    current: number | undefined;
    /** Shown once the list has scrolled under it. */
    visible: boolean;
    onJump: (year: number) => void;
  } = $props();

  let open = $state(false);

  const currentLabel = $derived(
    current === undefined ? '' : formatListYear(current),
  );
</script>

<!-- The year at the top of the list, pinned over the rows scrolling under it. -->
<div class="pointer-events-none sticky top-0 z-20 h-0">
  <div
    class={cn(
      'absolute inset-x-0 top-0 bg-background pb-2 pt-3 transition-opacity duration-150 ease-out px-4',
      visible || open ? 'pointer-events-auto opacity-100' : 'opacity-0',
    )}
  >
    <LabelledSeparator class="">
      <Popover.Root bind:open>
        <Popover.Trigger>
          {#snippet child({ props })}
            <Button
              {...props}
              variant="outline"
              tabindex={visible ? 0 : -1}
              class="h-auto gap-1.5 rounded-full border-dashed border-border py-1 pl-4 pr-3 leading-7 tabular-nums shadow-none"
              aria-label="Jump to a year, showing {currentLabel}"
            >
              {currentLabel}
              <ChevronsUpDown class="size-3.5! text-muted-foreground" />
            </Button>
          {/snippet}
        </Popover.Trigger>
        <Popover.Content class="w-72 p-1.5">
          <div
            class="grid max-h-[min(30rem,60dvh)] grid-cols-4 gap-0.5 overflow-y-auto"
          >
            {#each years as mark (mark.year)}
              <Button
                variant="ghost"
                class={cn(
                  'h-auto flex-col gap-0 py-1.5 tabular-nums',
                  mark.year === current && 'bg-muted',
                )}
                aria-label={describeListYear(mark)}
                aria-current={mark.year === current ? 'true' : undefined}
                onclick={() => {
                  open = false;
                  onJump(mark.year);
                }}
              >
                <span class="text-sm font-medium">
                  {formatListYear(mark.year)}
                </span>
                <span class="text-[11px] font-normal text-muted-foreground">
                  {mark.flights}
                </span>
              </Button>
            {/each}
          </div>
        </Popover.Content>
      </Popover.Root>
    </LabelledSeparator>
  </div>
</div>
