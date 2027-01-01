<script lang="ts">
  import { CircleAlert, LoaderCircle } from '@o7/icon/lucide';
  import { onDestroy, onMount, tick } from 'svelte';
  import { toast } from 'svelte-sonner';

  import type { ImportRun } from '../import-run.svelte';
  import StatusStep from '../StatusStep.svelte';

  import CheckStep from './check/CheckStep.svelte';
  import ColumnsStep from './columns/ColumnsStep.svelte';
  import { loadCustomFields } from './load-custom-fields';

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
  import {
    decodeCsv,
    readTable,
    type CsvTable,
  } from '#lib/import/csv/read-table.ts';
  import {
    applySavedMatching,
    saveMatching,
  } from '#lib/import/csv/saved-matching.ts';
  import { suggestTimesIn } from '#lib/import/csv/suggest-times-in.ts';
  import { api } from '#lib/trpc/index.ts';
  import type { CustomFieldDefinition } from '#lib/utils/custom-fields.ts';

  type CsvStep = 'columns' | 'check' | 'status';

  let {
    file,
    run,
    step,
    onstep,
    onback,
    onclose,
  }: {
    file: File;
    run: ImportRun;
    step: CsvStep;
    onstep: (step: CsvStep) => void;
    onback: () => void;
    onclose: () => void;
  } = $props();

  const userId = page.data.user!.id;
  const DEFAULT_ANSWERS: CsvAnswers = {
    order: null,
    timesIn: 'local',
    durationUnit: 'hours',
    choices: {},
  };

  let content = '';
  let table = $state.raw<CsvTable | null>(null);
  let columns = $state.raw<CsvColumn[]>([]);
  let fields = $state.raw<CustomFieldDefinition[]>([]);
  let ownReasons = $state.raw<string[]>([]);
  let answers = $state.raw<CsvAnswers>(DEFAULT_ANSWERS);
  /** Nobody answered yet, so a better guess may still replace it. */
  let isTimesInGuessed = true;
  /** What the Check step shows, and exactly what is saved after it. */
  let checked = $state.raw<{ input: CsvInput; result: CsvFlights } | null>(
    null,
  );
  let dedupe = $state(true);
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

  onMount(async () => {
    try {
      const [bytes, loaded, reasons] = await Promise.all([
        file.arrayBuffer(),
        loadCustomFields(),
        api.user.flightReasons.query(),
      ]);
      content = decodeCsv(bytes);
      fields = loaded;
      ownReasons = reasons;
      match(readTable(content));
    } catch (error) {
      console.error(error);
      failed = true;
    }
  });

  // The columns and the date order decide what the durations say. Until the
  // user answers, every change can lead to a better guess.
  $effect(() => {
    if (!input || !isTimesInGuessed || step !== 'columns') return;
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

  let container = $state<HTMLElement>();
  const show = async (next: CsvStep) => {
    onstep(next);
    await tick();
    container?.focus({ preventScroll: true });
    container?.scrollIntoView({ block: 'start' });
  };

  let isLeft = false;
  onDestroy(() => (isLeft = true));

  const check = async () => {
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
      answers = current.answers;
      checked = { input: current, result };
      // Also when the import stops here, to correct the file and come back.
      saveMatching(
        userId,
        current.table,
        current.columns,
        fields,
        current.answers,
      );
      await show('check');
    } catch (error) {
      toast.error('Failed to read the file');
      console.error(error);
    } finally {
      reading = false;
    }
  };

  const save = async () => {
    if (!checked) return;
    const { input } = checked;
    const saved = await run.start({
      read: (mappings) => readFlights(input, mappings),
      dedupe,
      mode: 'personal',
    });
    if (saved) await show('status');
  };
</script>

<div
  bind:this={container}
  tabindex="-1"
  role="group"
  aria-label={{ columns: 'Columns', check: 'Check', status: 'Status' }[step]}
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
  {:else if step === 'columns'}
    <ColumnsStep
      {input}
      {reading}
      onmatch={(next) => (columns = next)}
      onanswer={answer}
      onheaderchange={(hasHeader) => match(readTable(content, { hasHeader }))}
      onfieldscreated={addFields}
      onfieldupdated={updateField}
      {onback}
      onnext={check}
    />
  {:else if step === 'check' && checked}
    <CheckStep
      {...checked}
      bind:dedupe
      {run}
      onback={() => show('columns')}
      onimport={save}
    />
  {:else}
    <StatusStep {run} {onclose} />
  {/if}
</div>
