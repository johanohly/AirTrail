<script lang="ts">
  import { CircleAlert } from '@o7/icon/lucide';
  import type { Snippet } from 'svelte';

  import { Card } from '#lib/components/ui/card/index.ts';
  import { Label } from '#lib/components/ui/label/index.ts';
  import * as RadioGroup from '#lib/components/ui/radio-group/index.ts';
  import { Switch } from '#lib/components/ui/switch/index.ts';
  import type { DateQuestion } from '#lib/import/csv/column-formats.ts';
  import type { CsvAnswers } from '#lib/import/csv/read-flights.ts';
  import type { CsvTable } from '#lib/import/csv/read-table.ts';
  import { readDate, spellDate } from '#lib/import/csv/read-values.ts';
  import { minutesToHours, parseDuration } from '#lib/utils/duration-text.ts';

  let {
    table,
    answers,
    dateQuestion,
    isOrderOpen,
    hasTimesWithoutZone,
    duration,
    onanswer,
    onheaderchange,
  }: {
    table: CsvTable;
    answers: CsvAnswers;
    dateQuestion: DateQuestion | null;
    isOrderOpen: boolean;
    /** Some times don't say which time zone they are in. */
    hasTimesWithoutZone: boolean;
    /** An example of a duration that goes into a number field. */
    duration: string | null;
    onanswer: (change: Partial<CsvAnswers>) => void;
    onheaderchange: (hasHeader: boolean) => void;
  } = $props();

  const dateTitle = $derived(`What date is ${dateQuestion?.example}?`);
  const minutes = $derived(duration ? (parseDuration(duration) ?? 0) : 0);
</script>

{#snippet question(
  title: string,
  help: string,
  isOpen: boolean,
  answer: Snippet,
)}
  <div class="grid gap-2 p-3 min-[440px]:grid-cols-2 min-[440px]:gap-4">
    <div>
      <p class="flex items-center gap-1.5 text-sm font-medium">
        {#if isOpen}
          <CircleAlert
            size={16}
            class="shrink-0 text-amber-600 dark:text-amber-500"
          />
        {/if}
        {title}
      </p>
      <p class="text-xs text-muted-foreground text-pretty">{help}</p>
    </div>
    {@render answer()}
  </div>
{/snippet}

{#snippet choice(id: string, value: string, text: string)}
  <div class="flex min-h-6 items-center gap-2">
    <RadioGroup.Item {value} {id} />
    <Label for={id} class="font-normal">{text}</Label>
  </div>
{/snippet}

{#snippet dateAnswer()}
  <RadioGroup.Root
    value={isOrderOpen ? '' : (answers.order ?? '')}
    onValueChange={(value) => onanswer({ order: value as CsvAnswers['order'] })}
    aria-label={dateTitle}
  >
    {#each dateQuestion!.orders as order (order)}
      {@render choice(
        `csv-order-${order}`,
        order,
        spellDate(readDate(dateQuestion!.example, order)!.date),
      )}
    {/each}
  </RadioGroup.Root>
{/snippet}

{#snippet timesInAnswer()}
  <RadioGroup.Root
    value={answers.timesIn}
    onValueChange={(value) =>
      onanswer({ timesIn: value as CsvAnswers['timesIn'] })}
    aria-label="Departure and arrival times"
  >
    {@render choice(
      'csv-times-in-local',
      'local',
      'Local time at each airport',
    )}
    {@render choice('csv-times-in-utc', 'utc', 'UTC')}
  </RadioGroup.Root>
{/snippet}

{#snippet durationAnswer()}
  <RadioGroup.Root
    value={answers.durationUnit}
    onValueChange={(value) =>
      onanswer({ durationUnit: value as CsvAnswers['durationUnit'] })}
    aria-label="Durations in number fields"
  >
    {@render choice(
      'csv-unit-hours',
      'hours',
      `Save hours: ${minutesToHours(minutes)}`,
    )}
    {@render choice('csv-unit-minutes', 'minutes', `Save minutes: ${minutes}`)}
  </RadioGroup.Root>
{/snippet}

<div class="space-y-2">
  <h3 class="text-sm font-medium">How to read the values</h3>
  <Card class="divide-y p-0">
    {#if dateQuestion}
      {@render question(
        dateTitle,
        dateQuestion.orders.length > 2
          ? 'Every date in the file fits more than one way.'
          : 'Every date in the file fits both ways.',
        isOrderOpen,
        dateAnswer,
      )}
    {/if}
    {#if hasTimesWithoutZone}
      {@render question(
        'Departure and arrival times',
        'Pilot logbooks are often kept in UTC.',
        false,
        timesInAnswer,
      )}
    {/if}
    {#if duration}
      {@render question(
        'Durations in number fields',
        `A number field can't hold ${duration} as it is.`,
        false,
        durationAnswer,
      )}
    {/if}
    <div class="flex items-center justify-between gap-4 p-3">
      <Label for="csv-has-header" class="leading-normal">
        The first row has the column names
      </Label>
      <Switch
        id="csv-has-header"
        checked={table.hasHeader}
        onCheckedChange={onheaderchange}
      />
    </div>
  </Card>
</div>
