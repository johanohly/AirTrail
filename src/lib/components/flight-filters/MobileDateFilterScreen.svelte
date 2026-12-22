<script lang="ts">
  import { CalendarDate, type DateValue } from '@internationalized/date';
  import { ChevronLeft, ChevronRight } from '@o7/icon';

  import { page } from '$app/state';
  import {
    activeDatePreset,
    cloneFlightFilters,
    dateFilterSummary,
    datePresets,
    todayCalendarDate,
    toggleDatePreset,
    type DatePresetId,
  } from '#lib/components/flight-filters/model.ts';
  import type { FlightFilters } from '#lib/components/flight-filters/types.ts';
  import AnimatedSizeContainer from '#lib/components/ui/animated-size-container.svelte';
  import { Button } from '#lib/components/ui/button/index.ts';
  import * as CalendarParts from '#lib/components/ui/calendar/index.ts';
  import { DateRangePicker } from '#lib/primitives/index.ts';
  import { cn } from '#lib/utils/index.ts';
  import {
    getCalendarWeekStartsOn,
    getPreferences,
  } from '#lib/utils/preferences/index.ts';

  let {
    filters = $bindable(),
  }: {
    filters: FlightFilters;
  } = $props();

  const prefs = $derived(getPreferences(page.data.user));

  type DateMode = 'single' | 'range' | 'from' | 'to';

  const DATE_MODES: { value: DateMode; label: string }[] = [
    { value: 'single', label: 'Exact' },
    { value: 'range', label: 'Range' },
    { value: 'from', label: 'From' },
    { value: 'to', label: 'Until' },
  ];

  const inferDateMode = (f: FlightFilters): DateMode => {
    if (f.fromDate && f.toDate) {
      return f.fromDate.compare(f.toDate) === 0 ? 'single' : 'range';
    }
    if (f.fromDate) return 'from';
    if (f.toDate) return 'to';
    return 'single';
  };

  // The mode can't be derived from the dates alone: a range with only its
  // first day picked has the same `fromDate` and `toDate` as an exact date.
  let mode = $state<DateMode>(inferDateMode(filters));
  let calendarPlaceholder = $state<DateValue | undefined>(undefined);

  function updateFilters(next: Partial<FlightFilters>) {
    filters = cloneFlightFilters(filters, next);
  }

  function setDateMode(next: DateMode) {
    mode = next;
    const today = new CalendarDate(
      new Date().getFullYear(),
      new Date().getMonth() + 1,
      new Date().getDate(),
    );
    const anchor = filters.fromDate ?? filters.toDate ?? today;

    if (mode === 'single') {
      updateFilters({ fromDate: anchor, toDate: anchor });
    } else if (mode === 'range') {
      if (!filters.fromDate && !filters.toDate) return;
      updateFilters({
        fromDate: filters.fromDate ?? anchor,
        toDate: filters.toDate ?? anchor,
      });
    } else if (mode === 'from') {
      updateFilters({ fromDate: anchor, toDate: undefined });
    } else {
      updateFilters({ fromDate: undefined, toDate: anchor });
    }
  }

  const today = todayCalendarDate();
  const activePreset = $derived(activeDatePreset(filters, today));

  function togglePreset(id: DatePresetId) {
    filters = toggleDatePreset(filters, id, today);
    mode = filters.fromDate ? 'range' : mode;
    calendarPlaceholder = filters.fromDate;
  }

  // Outside range mode the selected day is passed as a finished one-day range,
  // so the calendar starts over on the next tap instead of extending it.
  const dateRangeValue = $derived.by(() => {
    if (mode !== 'range') {
      const anchor = filters.fromDate ?? filters.toDate;
      return { start: anchor, end: anchor };
    }
    return {
      start: filters.fromDate,
      end:
        filters.fromDate && filters.toDate?.compare(filters.fromDate) === 0
          ? undefined
          : filters.toDate,
    };
  });

  $effect(() => {
    const anchor = filters.fromDate ?? filters.toDate;
    if (anchor && !calendarPlaceholder) calendarPlaceholder = anchor;
  });

  function handleDateRangeChange(
    value:
      { start: DateValue | undefined; end: DateValue | undefined } | undefined,
  ) {
    const start = value?.start as CalendarDate | undefined;
    const end = value?.end as CalendarDate | undefined;

    // Outside range mode every tap sets `start`; a missing one means the
    // selected day was tapped again, which clears it.
    const anchor = mode === 'range' ? (start ?? end) : start;
    if (!anchor) {
      updateFilters({ fromDate: undefined, toDate: undefined });
      return;
    }
    calendarPlaceholder = anchor;

    if (mode === 'single') {
      updateFilters({ fromDate: anchor, toDate: anchor });
    } else if (mode === 'from') {
      updateFilters({ fromDate: anchor, toDate: undefined });
    } else if (mode === 'to') {
      updateFilters({ fromDate: undefined, toDate: anchor });
    } else {
      updateFilters({
        fromDate: start,
        toDate: end ?? start,
      });
    }
  }
</script>

<AnimatedSizeContainer height class="max-h-[72dvh]">
  <div class="max-h-[72dvh] overflow-y-auto p-4">
    <div class="mb-3 text-sm text-muted-foreground">
      {dateFilterSummary(filters, prefs)}
    </div>
    <div class="mb-3 flex gap-2 overflow-x-auto">
      {#each datePresets as preset (preset.id)}
        <button
          type="button"
          class={cn(
            'h-8 shrink-0 rounded-full border px-3 text-xs font-semibold transition-colors',
            activePreset === preset.id
              ? 'border-foreground bg-foreground text-background'
              : 'bg-background text-muted-foreground active:bg-muted',
          )}
          aria-pressed={activePreset === preset.id}
          onclick={() => togglePreset(preset.id)}
        >
          {preset.label}
        </button>
      {/each}
    </div>
    <div class="mb-4 flex gap-2 overflow-x-auto">
      {#each DATE_MODES as option (option.value)}
        <button
          type="button"
          class={cn(
            'h-8 shrink-0 rounded-full border px-3 text-xs font-semibold transition-colors',
            mode === option.value
              ? 'border-foreground bg-foreground text-background'
              : 'bg-background text-muted-foreground active:bg-muted',
          )}
          aria-pressed={mode === option.value}
          onclick={() => setDateMode(option.value)}
        >
          {option.label}
        </button>
      {/each}
    </div>

    <DateRangePicker.Root
      value={dateRangeValue}
      onValueChange={handleDateRangeChange}
      bind:placeholder={calendarPlaceholder}
      weekdayFormat="short"
      weekStartsOn={getCalendarWeekStartsOn(prefs)}
      fixedWeeks
      closeOnRangeSelect={false}
      class="mx-auto flex w-full max-w-[340px] flex-col gap-2"
    >
      <DateRangePicker.Calendar
        class="rounded-xl border bg-background p-3 shadow-xs"
      >
        {#snippet children({ months, weekdays })}
          <DateRangePicker.Header class="flex items-center justify-between">
            <CalendarParts.PrevButton>
              <ChevronLeft class="size-4" />
            </CalendarParts.PrevButton>
            <DateRangePicker.Heading class="text-sm font-medium" />
            <CalendarParts.NextButton>
              <ChevronRight class="size-4" />
            </CalendarParts.NextButton>
          </DateRangePicker.Header>
          <div class="pt-3">
            {#each months as month (month.value)}
              <DateRangePicker.Grid
                class="w-full border-collapse select-none space-y-1"
              >
                <DateRangePicker.GridHead>
                  <DateRangePicker.GridRow
                    class="mb-1 flex w-full justify-center"
                  >
                    {#each weekdays as day (day)}
                      <DateRangePicker.HeadCell
                        class="w-9 text-center text-xs font-normal text-muted-foreground min-[360px]:w-10"
                      >
                        {day.slice(0, 2)}
                      </DateRangePicker.HeadCell>
                    {/each}
                  </DateRangePicker.GridRow>
                </DateRangePicker.GridHead>
                <DateRangePicker.GridBody>
                  {#each month.weeks as weekDates (weekDates)}
                    <DateRangePicker.GridRow class="flex w-full justify-center">
                      {#each weekDates as date (date)}
                        <DateRangePicker.Cell
                          {date}
                          month={month.value}
                          class="relative m-0 size-9 overflow-visible p-0 text-center text-sm min-[360px]:size-10"
                        >
                          <DateRangePicker.Day
                            class={cn(
                              'group relative inline-flex size-9 min-[360px]:size-10 items-center justify-center rounded-md border border-transparent bg-transparent p-0 text-sm font-normal transition-colors',
                              'hover:bg-muted focus-visible:ring-1 focus-visible:ring-ring',
                              'data-disabled:pointer-events-none data-disabled:text-foreground/30 data-outside-month:pointer-events-none data-outside-month:text-muted-foreground/40',
                              'data-highlighted:rounded-none data-highlighted:bg-muted',
                              'data-selected:bg-muted data-selected:[&:not([data-selection-start])]:[&:not([data-selection-end])]:rounded-none',
                              'data-selection-start:rounded-md data-selection-start:bg-foreground data-selection-start:text-background data-selection-start:font-semibold',
                              'data-selection-end:rounded-md data-selection-end:bg-foreground data-selection-end:text-background data-selection-end:font-semibold',
                            )}
                          >
                            {date.day}
                          </DateRangePicker.Day>
                        </DateRangePicker.Cell>
                      {/each}
                    </DateRangePicker.GridRow>
                  {/each}
                </DateRangePicker.GridBody>
              </DateRangePicker.Grid>
            {/each}
          </div>
        {/snippet}
      </DateRangePicker.Calendar>
    </DateRangePicker.Root>

    <Button
      variant="outline"
      class="mt-4 h-11 w-full"
      onclick={() => updateFilters({ fromDate: undefined, toDate: undefined })}
    >
      Clear date
    </Button>
  </div>
</AnimatedSizeContainer>
