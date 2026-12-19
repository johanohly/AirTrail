<script lang="ts">
  import { describeListYear, formatListYear } from './flight-list-groups';
  import type { YearMark } from './flight-list-years.svelte';

  import { Button } from '#lib/components/ui/button/index.ts';
  import * as Tooltip from '#lib/components/ui/tooltip/index.ts';
  import { cn } from '#lib/utils/index.ts';

  let {
    years,
    current,
    viewportHeight,
    topInset = 0,
    onJump,
  }: {
    years: YearMark[];
    current: number | undefined;
    viewportHeight: number;
    /** How much of the top of the viewport something pinned covers. */
    topInset?: number;
    onJump: (year: number) => void;
  } = $props();

  /** Room the floating toolbar takes at the bottom of the screen. */
  const TOOLBAR_SPACE = 96;
  /** Clear space kept above and below the rail. */
  const MARGIN = 64;
  /** The dialog's padding, which the sticky offset already includes. */
  const DIALOG_PADDING = 24;

  const spacing = $derived(
    Math.max(
      6,
      Math.min(
        16,
        (viewportHeight - topInset - TOOLBAR_SPACE - 2 * MARGIN) / years.length,
      ),
    ),
  );
  // A long history labels every fifth year and the ones on screen, like a
  // ruler, so the column stays quiet.
  const labelAll = $derived(years.length <= 12 && spacing >= 14);
</script>

<!-- Comes last in the list so that it isn't the first thing focused, and
     sticks to the bottom edge, from where it centres itself in the space
     between anything pinned at the top and the toolbar. -->
<div
  class="pointer-events-none sticky bottom-0 z-20 h-0"
  style:--rail-mid="{(viewportHeight - topInset + TOOLBAR_SPACE) / 2 -
    DIALOG_PADDING}px"
>
  <nav
    aria-label="Years"
    class="pointer-events-auto absolute -right-4 bottom-[var(--rail-mid)] flex translate-y-1/2 flex-col"
  >
    {#each years as mark (mark.year)}
      {@const showLabel = labelAll || mark.inView || mark.year % 5 === 0}
      <Tooltip.Root delayDuration={0} disableHoverableContent>
        <Tooltip.Trigger>
          {#snippet child({ props })}
            <Button
              {...props}
              variant="ghost"
              class="group h-auto w-auto justify-end gap-2 rounded-sm p-0 hover:bg-transparent"
              style="height: {spacing}px"
              aria-label="Jump to {describeListYear(mark)}"
              aria-current={mark.year === current ? 'true' : undefined}
              onclick={() => onJump(mark.year)}
            >
              {#if showLabel}
                <span
                  class={cn(
                    'text-[11px] font-normal leading-none tabular-nums transition-colors duration-150',
                    mark.inView
                      ? 'text-foreground'
                      : 'text-muted-foreground/70 group-hover:text-foreground',
                  )}
                >
                  {formatListYear(mark.year)}
                </span>
              {/if}
              <span
                class={cn(
                  'h-0.5 w-3 rounded-full transition-[background-color,width] duration-150 group-hover:w-4 group-focus-visible:w-4',
                  mark.inView
                    ? 'bg-foreground/60'
                    : 'bg-foreground/15 group-hover:bg-foreground/40 group-focus-visible:bg-foreground/40',
                  !showLabel && 'w-2 group-hover:w-3',
                )}
              ></span>
            </Button>
          {/snippet}
        </Tooltip.Trigger>
        <Tooltip.Content side="left" sideOffset={6} class="tabular-nums">
          {describeListYear(mark)}
        </Tooltip.Content>
      </Tooltip.Root>
    {/each}
  </nav>
</div>
