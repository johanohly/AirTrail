<script lang="ts">
  import { cn, pluralize } from '#lib/utils/index.ts';

  let {
    years,
    year = $bindable(),
  }: {
    /** Every year from the first to the last, also those without flights. */
    years: { year: number; flights: number[] }[];
    year: number | null;
  } = $props();

  const BAR_HEIGHT = 26;
  const most = $derived(Math.max(...years.map((y) => y.flights.length)));
  /** How many years to go from one label to the next. */
  const step = $derived.by(() => {
    if (years.length > 14) return 5;
    return years.length > 7 ? 2 : 1;
  });

  const hasLabel = (index: number) => {
    const last = years.length - 1;
    if (year !== null) return years[index]!.year === year;
    return index === last || (index % step === 0 && last - index >= step);
  };
  const labelPlace = (index: number) => {
    if (index === 0) return 'left-0';
    return index === years.length - 1 ? 'right-0' : 'left-1/2 -translate-x-1/2';
  };
</script>

<!-- Radio buttons: one stop for Tab, and the arrow keys walk the years. -->
<div class="flex gap-px" role="radiogroup" aria-label="Year">
  {#each years as item, index (item.year)}
    {@const count = item.flights.length}
    {@const name = `${item.year}, ${count.toLocaleString()} ${pluralize(count, 'flight')}`}
    <label
      class="group relative flex h-12 min-w-0 flex-1 cursor-pointer flex-col justify-end rounded-sm has-disabled:cursor-default has-focus-visible:ring-2 has-focus-visible:ring-ring"
      title={name}
    >
      <input
        type="radio"
        name="import-year"
        class="sr-only"
        value={item.year}
        bind:group={year}
        disabled={!count}
        aria-label={name}
      />
      <span
        style:height="{Math.max((count / most) * BAR_HEIGHT, count ? 3 : 1)}px"
        class={cn(
          'w-full rounded-[2px] transition-colors',
          !count && 'bg-border',
          count &&
            (year === null || year === item.year
              ? 'bg-primary/70 group-hover:bg-primary'
              : 'bg-primary/25 group-hover:bg-primary/50'),
        )}
      ></span>
      <span
        class={cn(
          'relative h-5 text-[11px] leading-5 tabular-nums text-muted-foreground',
          year === item.year && 'font-medium text-foreground',
        )}
        aria-hidden="true"
      >
        {#if hasLabel(index)}
          <span class={cn('absolute', labelPlace(index))}>{item.year}</span>
        {/if}
      </span>
    </label>
  {/each}
</div>
