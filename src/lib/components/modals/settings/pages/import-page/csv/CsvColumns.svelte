<script lang="ts">
  import { CircleAlert, LoaderCircle } from '@o7/icon/lucide';
  import { onDestroy, onMount } from 'svelte';
  import { toast } from 'svelte-sonner';

  import type { ImportFile } from '../import-file.svelte';

  import ColumnsStep from './columns/ColumnsStep.svelte';

  import { page } from '$app/state';
  import * as Alert from '#lib/components/ui/alert/index.ts';
  import { Button } from '#lib/components/ui/button/index.ts';
  import {
    customTarget,
    matchColumns,
    type ColumnTarget,
    type CsvColumn,
  } from '#lib/import/csv/match-columns.ts';
  import {
    readFlights,
    type CsvAnswers,
    type CsvFlights,
    type CsvInput,
  } from '#lib/import/csv/read-flights.ts';
  import { readTable, type CsvTable } from '#lib/import/csv/read-table.ts';
  import {
    applySavedMatching,
    saveMatching,
  } from '#lib/import/csv/saved-matching.ts';
  import { suggestTimesIn } from '#lib/import/csv/suggest-times-in.ts';
  import { loadCustomFields } from '#lib/import/load-custom-fields.ts';
  import { api } from '#lib/trpc/index.ts';
  import type { CustomFieldDefinition } from '#lib/utils/custom-fields.ts';

  let {
    file,
    onback,
    ondone,
  }: {
    file: ImportFile;
    onback: () => void;
    /** With what the columns mean, and the flights that gives. */
    ondone: (columns: CsvInput, flights: CsvFlights) => void;
  } = $props();

  const userId = page.data.user!.id;
  const DEFAULT_ANSWERS: CsvAnswers = {
    order: null,
    timesIn: 'local',
    durationUnit: 'hours',
    choices: {},
  };

  let table = $state.raw<CsvTable | null>(null);
  let columns = $state.raw<CsvColumn[]>([]);
  let fields = $state.raw<CustomFieldDefinition[]>([]);
  let ownReasons = $state.raw<string[]>([]);
  let answers = $state.raw<CsvAnswers>(DEFAULT_ANSWERS);
  /** Nobody answered yet, so a better guess may still replace it. */
  let isTimesInGuessed = true;
  let reading = $state(false);
  let failed = $state(false);

  const input = $derived<CsvInput | null>(
    table && { table, columns, fields, answers, ownReasons },
  );

  const match = (next: CsvTable) => {
    const matched = matchColumns(next, fields);
    const saved = applySavedMatching(userId, next, matched, fields);
    table = next;
    columns = saved?.columns ?? matched;
    answers = saved?.answers ?? DEFAULT_ANSWERS;
    isTimesInGuessed = !saved;
  };

  let container = $state<HTMLElement>();
  onMount(async () => {
    container?.focus({ preventScroll: true });
    container?.scrollIntoView({ block: 'start' });
    try {
      const [loaded, reasons] = await Promise.all([
        loadCustomFields(),
        api.user.flightReasons.query(),
      ]);
      fields = loaded;
      ownReasons = reasons;
      if (file.columns) {
        ({ table, columns, answers } = file.columns);
        isTimesInGuessed = false;
      } else match(readTable(file.content));
    } catch (error) {
      console.error(error);
      failed = true;
    }
  });

  // The columns and the date order decide what the durations say. Until the
  // user answers, every change can lead to a better guess.
  $effect(() => {
    if (!input || !isTimesInGuessed) return;
    let isCurrent = true;
    suggestTimesIn(input).then(
      (timesIn) => {
        if (isCurrent && isTimesInGuessed && timesIn !== answers.timesIn)
          answers = { ...answers, timesIn };
      },
      (error) => console.error(error),
    );
    return () => (isCurrent = false);
  });

  const answer = (change: Partial<CsvAnswers>) => {
    if (change.timesIn) isTimesInGuessed = false;
    answers = { ...answers, ...change };
  };

  /** Matches columns to the fields that were just created for them. */
  const addFields = (created: Map<number, CustomFieldDefinition>) => {
    fields = [...fields, ...created.values()];
    columns = columns.map((column) => {
      const field = created.get(column.index);
      return field ? { ...column, target: customTarget(field) } : column;
    });
  };
  const updateField = (updated: CustomFieldDefinition) => {
    fields = fields.map((field) => (field.id === updated.id ? updated : field));
  };

  let isLeft = false;
  onDestroy(() => (isLeft = true));

  const readWithColumns = async () => {
    if (!input) return;
    reading = true;
    try {
      // The suggestion on the screen may still be on its way.
      const timesIn = isTimesInGuessed
        ? await suggestTimesIn(input)
        : input.answers.timesIn;
      const current = { ...input, answers: { ...input.answers, timesIn } };
      const result = await readFlights(current);
      if (isLeft) return;
      // Also when the import stops here, to correct the file and come back.
      saveMatching(
        userId,
        current.table,
        current.columns,
        fields,
        current.answers,
      );
      ondone(current, result);
    } catch (error) {
      toast.error('Failed to read the file');
      console.error(error);
    } finally {
      reading = false;
    }
  };
</script>

<div
  bind:this={container}
  tabindex="-1"
  role="group"
  aria-label="Columns"
  class="scroll-mt-14 outline-none"
>
  {#if failed || (table && !table.rows.length)}
    <Alert.Root variant="warning">
      <CircleAlert />
      <Alert.Description>
        {failed
          ? "The file couldn't be read. Go back and choose it again."
          : 'The file has no rows with flights.'}
      </Alert.Description>
    </Alert.Root>
    <div class="mt-4">
      <Button variant="secondary" onclick={onback}>Back</Button>
    </div>
  {:else if !input}
    <div class="flex justify-center py-12" role="status">
      <LoaderCircle class="animate-spin text-muted-foreground" />
      <span class="sr-only">Reading the file</span>
    </div>
  {:else}
    <ColumnsStep
      {input}
      {reading}
      onmatch={(next) => (columns = next)}
      onanswer={answer}
      onheaderchange={(hasHeader) =>
        match(readTable(file.content, { hasHeader }))}
      onfieldscreated={addFields}
      onfieldupdated={updateField}
      {onback}
      onnext={readWithColumns}
    />
  {/if}
</div>
