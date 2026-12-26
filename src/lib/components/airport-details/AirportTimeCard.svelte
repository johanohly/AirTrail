<script lang="ts">
  import { Moon, Sun } from '@o7/icon/lucide';

  import { page } from '$app/state';
  import { timeDifferenceLabel } from '#lib/utils/datetime/index.ts';
  import {
    formatCompactDateWithWeekday,
    formatTime,
    getPreferences,
  } from '#lib/utils/preferences/index.ts';

  let { tz, now }: { tz?: string | null; now: Date } = $props();

  const prefs = $derived(getPreferences(page.data.user));

  const resolvedTz = $derived(tz ?? 'UTC');

  const localTime = $derived(formatTime(now, prefs, resolvedTz));

  const localDateLabel = $derived(
    formatCompactDateWithWeekday(now, resolvedTz),
  );

  const offsetLabel = $derived.by(() => {
    try {
      const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: resolvedTz,
        timeZoneName: 'shortOffset',
      }).formatToParts(now);
      const tzn = parts.find((p) => p.type === 'timeZoneName')?.value ?? 'UTC';
      return tzn.replace(/^GMT/, 'UTC').replace(/^UTC$/, 'UTC+0');
    } catch {
      return 'UTC+0';
    }
  });

  const tzCityLabel = $derived(
    (resolvedTz.split('/').at(-1) ?? resolvedTz).replace(/_/g, ' '),
  );

  const localHour = $derived.by(() => {
    try {
      const fmt = new Intl.DateTimeFormat('en-US', {
        timeZone: resolvedTz,
        hour: 'numeric',
        hour12: false,
      });
      return parseInt(fmt.format(now));
    } catch {
      return now.getUTCHours();
    }
  });
  const isDaytime = $derived(localHour >= 6 && localHour < 19);

  const deltaLabel = $derived(
    timeDifferenceLabel(
      resolvedTz,
      Intl.DateTimeFormat().resolvedOptions().timeZone,
      now,
    ) ?? 'Same as you',
  );
</script>

<section class="px-4 py-4">
  <h3 class="text-xs uppercase tracking-wider text-muted-foreground mb-2.5">
    Local time
  </h3>

  <div class="rounded-lg border border-border/60 bg-background/40 px-3 py-2.5">
    <div class="flex items-center justify-between gap-3">
      <div class="min-w-0">
        <p
          class="text-3xl font-semibold leading-none tabular-nums tracking-tight"
        >
          {localTime}
        </p>
        <p class="text-sm text-muted-foreground mt-1.5 truncate tabular-nums">
          {localDateLabel}
        </p>
      </div>
      {#if isDaytime}
        <Sun size={24} class="shrink-0 text-amber-400" aria-hidden="true" />
      {:else}
        <Moon size={24} class="shrink-0 text-slate-400" aria-hidden="true" />
      {/if}
    </div>
  </div>

  <div
    class="flex flex-wrap items-center gap-x-2 gap-y-1 mt-3 text-xs text-muted-foreground"
  >
    <span class="truncate">
      <span class="font-semibold text-foreground">{tzCityLabel}</span>
      <span class="tabular-nums"> · {offsetLabel}</span>
    </span>
    <span aria-hidden="true">·</span>
    <span>{deltaLabel}</span>
  </div>
</section>
