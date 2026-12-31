<script lang="ts">
  import type { Snippet } from 'svelte';

  import {
    timeDisplayTether,
    type TimeDisplayMode,
    type TimeDisplaySide,
  } from './time-display-tether.svelte';
  import { zoneLabel } from './zone-label';

  import { page } from '$app/state';
  import { getModalContext } from '#lib/components/ui/modal/Modal.svelte';
  import { Tooltip as TooltipPrimitive } from '#lib/primitives/index.ts';
  import { cn } from '#lib/utils/index.ts';
  import type { TimingSummary } from '#lib/flight/timing.ts';
  import {
    formatCompactDate,
    formatDate,
    formatTime,
    getPreferences,
  } from '#lib/utils/preferences/index.ts';

  type Variant = 'time' | 'date' | 'datetime';
  type DateStyle = 'preference' | 'compact';

  let {
    date,
    airportTz = null,
    airportLabel = null,
    mode = 'flight',
    variant = 'datetime',
    dateStyle = 'preference',
    side = 'top',
    timing,
    class: className,
    children,
  }: {
    date: Date | null | undefined;
    airportTz?: string | null;
    airportLabel?: string | null;
    mode?: TimeDisplayMode;
    variant?: Variant;
    dateStyle?: DateStyle;
    side?: TimeDisplaySide;
    timing?: TimingSummary;
    class?: string;
    children?: Snippet;
  } = $props();

  const prefs = $derived(getPreferences(page.data.user));

  const systemTz = $derived(
    typeof Intl !== 'undefined'
      ? Intl.DateTimeFormat().resolvedOptions().timeZone
      : 'UTC',
  );

  const primaryTz = $derived.by(() => {
    if (mode === 'plain') return systemTz;
    if (prefs.flightTimeDisplay === 'utc') return 'UTC';
    if (prefs.flightTimeDisplay === 'system') return systemTz;
    return airportTz ?? 'UTC';
  });

  const inlineLabel = $derived.by(() => {
    if (!date) return '';
    if (variant === 'time') return formatTime(date, prefs, primaryTz);

    const dateLabel =
      dateStyle === 'compact'
        ? formatCompactDate(date, primaryTz)
        : formatDate(date, prefs, primaryTz);
    if (variant === 'date') return dateLabel;

    return `${dateLabel}, ${formatTime(date, prefs, primaryTz)}`;
  });

  const modalCtx = getModalContext();
  const payload = $derived.by(() => {
    if (!date) return undefined;
    const modalZ = modalCtx?.getContentZIndex();
    return {
      date,
      airportTz,
      airportLabel,
      mode,
      side,
      headline: timing?.headline ?? null,
      headlineStatus: timing?.status ?? null,
      scheduled: timing?.scheduled ?? null,
      isSchedule: timing?.isSchedule ?? false,
      note: timing?.evidence.length
        ? timing.evidence
            .map((n) => `${n.label} ${formatTime(n.date, prefs, primaryTz)}`)
            .join(', ')
        : null,
      noteZone: zoneLabel(primaryTz, date, {
        tz: mode === 'flight' ? airportTz : null,
        label: airportLabel,
      }),
      zIndex: modalZ !== undefined ? modalZ + 5 : undefined,
    };
  });
</script>

{#if date}
  <TooltipPrimitive.Trigger tether={timeDisplayTether} {payload}>
    {#snippet child({ props })}
      <span
        {...props}
        class={cn(
          'cursor-default underline decoration-dotted decoration-transparent underline-offset-2 transition-colors hover:decoration-muted-foreground/50',
          className,
        )}
      >
        {#if children}{@render children()}{:else}{inlineLabel}{/if}
      </span>
    {/snippet}
  </TooltipPrimitive.Trigger>
{/if}
