<script lang="ts" module>
  export type CsvStep = 'columns' | 'check' | 'status';
</script>

<script lang="ts">
  import { CircleAlert, LoaderCircle } from '@o7/icon/lucide';
  import { onMount, tick } from 'svelte';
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
    type CsvAnswers,
    type CsvFlights,
    type CsvSource,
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
  import { suggestClock } from '#lib/import/csv/suggest-clock.ts';
  import { processFile } from '#lib/import/index.ts';
  import type { ImportMappings } from '#lib/import/model.ts';
  import { api } from '#lib/trpc/index.ts';
  import type { CustomFieldDefinition } from '#lib/utils/custom-fields.ts';

  let {
    file,
    run,
    step = $bindable('columns'),
    onback,
    onclose,
  }: {
    file: File;
    run: ImportRun;
    step?: CsvStep;
    onback: () => void;
    onclose: () => void;
  } = $props();

  const userId = page.data.user!.id;
  const DEFAULT_ANSWERS: CsvAnswers = {
    order: null,
    clock: 'local',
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
  let isClockGuessed = true;
  let result = $state.raw<CsvFlights | null>(null);
  let dedupe = $state(true);
  let reading = $state(false);
  let failed = $state(false);

  const source = $derived<CsvSource | null>(
    table && { table, columns, fields, answers, ownReasons },
  );
  const matchedColumns = $derived(
    columns.map(({ target }) => target ?? '').join('|'),
  );

  const match = (next: CsvTable) => {
    const matched = matchColumns(next, fields);
    const saved = applySavedMatching(userId, next, matched, fields);
    table = next;
    columns = saved?.columns ?? matched;
    answers = saved?.answers ?? DEFAULT_ANSWERS;
    isClockGuessed = !saved;
  };

  onMount(async () => {
    step = 'columns';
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

  // Which columns have the times decides what the durations say about them.
  $effect(() => {
    void matchedColumns;
    void answers.order;
    if (!source || !isClockGuessed || step !== 'columns') return;
    let isCurrent = true;
    suggestClock(source).then(
      (clock) => {
        if (isCurrent && isClockGuessed && clock !== answers.clock)
          answers = { ...answers, clock };
      },
      (error) => console.error(error),
    );
    return () => (isCurrent = false);
  });

  const answer = (change: Partial<CsvAnswers>) => {
    if (change.clock) isClockGuessed = false;
    answers = { ...answers, ...change };
  };

  /** Loads the fields again, and matches columns to the ones just created. */
  const updateFields = async (created: Map<number, { id: number }>) => {
    fields = await loadCustomFields();
    columns = columns.map((column) => {
      const field = created.get(column.index);
      const target: ColumnTarget | null = field
        ? customTarget(field)
        : column.target;
      return { ...column, target };
    });
  };

  let container = $state<HTMLElement>();
  const show = async (next: CsvStep) => {
    step = next;
    await tick();
    container?.focus({ preventScroll: true });
    container?.scrollIntoView({ block: 'nearest' });
    container?.scrollIntoView({ block: 'start' });
  };

  const read = (mappings?: ImportMappings) =>
    processFile(file, 'csv', {
      filterOwner: false,
      airlineFromFlightNumber: true,
      importMode: 'personal',
      airportMapping: mappings?.airports,
      airlineMapping: mappings?.airlines,
      aircraftMapping: mappings?.aircraft,
      csv: source!,
    }) as Promise<CsvFlights>;

  const check = async () => {
    if (!source) return;
    reading = true;
    try {
      // Also when the import stops here, to correct the file and come back.
      saveMatching(userId, source.table, columns, fields, answers);
      result = await read();
      await show('check');
    } catch (error) {
      toast.error('Failed to read the file');
      console.error(error);
    } finally {
      reading = false;
    }
  };

  const save = async () => {
    const saved = await run.start({ read, dedupe, mode: 'personal' });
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
  {:else if !source}
    <div class="flex justify-center py-12" role="status">
      <LoaderCircle class="animate-spin text-muted-foreground" />
      <span class="sr-only">Reading the file</span>
    </div>
  {:else if step === 'columns'}
    <ColumnsStep
      {source}
      {reading}
      onmatch={(next) => (columns = next)}
      onanswer={answer}
      onheaderchange={(hasHeader) => match(readTable(content, { hasHeader }))}
      onfieldschange={updateFields}
      {onback}
      onnext={check}
    />
  {:else if step === 'check' && result}
    <CheckStep
      {source}
      {result}
      bind:dedupe
      {run}
      onback={() => show('columns')}
      onimport={save}
    />
  {:else}
    <StatusStep {run} {onclose} />
  {/if}
</div>
