<script lang="ts">
  import { CircleAlert } from '@o7/icon/lucide';

  import CreateFieldsModal from '../../fields/CreateFieldsModal.svelte';

  import ColumnList from './ColumnList.svelte';
  import ReadingOptions from './ReadingOptions.svelte';
  import UnmatchedNotice from './UnmatchedNotice.svelte';

  import { page } from '$app/state';
  import { hasClientPermission } from '#lib/authorization/permissions.ts';
  import * as Alert from '#lib/components/ui/alert/index.ts';
  import { Button } from '#lib/components/ui/button/index.ts';
  import * as Tabs from '#lib/components/ui/tabs/index.ts';
  import { dateOrders } from '#lib/import/csv/column-formats.ts';
  import {
    assignTarget,
    missingColumns,
    suggestFieldType,
    type CsvColumn,
  } from '#lib/import/csv/match-columns.ts';
  import {
    durationForNumberField,
    hasTimesWithoutZone,
    unmatchedValues,
  } from '#lib/import/csv/open-questions.ts';
  import type { CsvAnswers, CsvInput } from '#lib/import/csv/read-flights.ts';
  import type {
    CustomFieldDefinition,
    FieldType,
  } from '#lib/utils/custom-fields.ts';

  let {
    input,
    reading,
    onmatch,
    onanswer,
    onheaderchange,
    onfieldscreated,
    onfieldupdated,
    onback,
    onnext,
  }: {
    input: CsvInput;
    reading: boolean;
    onmatch: (columns: CsvColumn[]) => void;
    onanswer: (change: Partial<CsvAnswers>) => void;
    onheaderchange: (hasHeader: boolean) => void;
    /** With the fields that were created, by the index of their column. */
    onfieldscreated: (created: Map<number, CustomFieldDefinition>) => void;
    onfieldupdated: (field: CustomFieldDefinition) => void;
    onback: () => void;
    onnext: () => void;
  } = $props();

  const { table, columns, fields, answers, ownReasons } = $derived(input);

  /** A select field needs options first, and a file doesn't say which. */
  const NEW_FIELD_TYPES: FieldType[] = [
    'text',
    'textarea',
    'number',
    'duration',
    'boolean',
    'date',
  ];

  let filter = $state('all');
  let creating = $state(false);

  const missing = $derived(missingColumns(columns));
  const leftOut = $derived(columns.filter(({ target }) => !target));
  const unmatched = $derived(leftOut.filter(({ values }) => values.length));
  const empty = $derived(leftOut.length - unmatched.length);
  const dates = $derived(dateOrders(columns, fields, answers.order));
  const isOrderOpen = $derived(
    dates.question !== null &&
      !dates.question.orders.some((order) => order === answers.order),
  );
  const canCreate = $derived(
    hasClientPermission(page.data.authorization, 'custom_fields.manage'),
  );
  const hint = $derived.by(() => {
    if (missing.length) return `Choose ${missing.join(' and ')} first`;
    return isOrderOpen ? 'Answer the date question first' : null;
  });
</script>

<!-- What is being read must not change under it. -->
<div class="space-y-5 pt-2" inert={reading}>
  {#if missing.length}
    <Alert.Root variant="warning">
      <CircleAlert />
      <Alert.Description>
        <p class="font-medium text-foreground">
          Which column has {missing.join(' and ')}?
        </p>
        <p class="mt-0.5 text-pretty">
          Every flight needs a date, a departure airport and an arrival airport.
          Choose the column below, or add it to your file and upload it again.
        </p>
      </Alert.Description>
    </Alert.Root>
  {/if}

  <ReadingOptions
    {table}
    {answers}
    dateQuestion={dates.question}
    {isOrderOpen}
    hasTimesWithoutZone={hasTimesWithoutZone(columns)}
    duration={durationForNumberField(columns, fields)}
    {onanswer}
    {onheaderchange}
  />

  <div class="space-y-2">
    <div class="flex flex-wrap items-end justify-between gap-2">
      <div>
        <h3 class="text-sm font-medium">What each column means</h3>
        <p
          class="text-xs tabular-nums text-muted-foreground"
          aria-live="polite"
        >
          {columns.length - leftOut.length} of {columns.length}
          columns matched{empty ? `, ${empty} empty` : ''}
        </p>
      </div>
      <Tabs.Root bind:value={filter}>
        <Tabs.List aria-label="Columns to show">
          <Tabs.Trigger value="all">All</Tabs.Trigger>
          <Tabs.Trigger value="unmatched">Not imported</Tabs.Trigger>
        </Tabs.List>
      </Tabs.Root>
    </div>

    {#if unmatched.length && !missing.length}
      <UnmatchedNotice
        columns={unmatched}
        {canCreate}
        oncreate={() => (creating = true)}
        onnote={() =>
          onmatch(
            unmatched.reduce<CsvColumn[]>(
              (all, { index }) => assignTarget(all, index, 'note'),
              columns,
            ),
          )}
      />
    {/if}

    <ColumnList
      shown={filter === 'all' ? columns : leftOut}
      {columns}
      {fields}
      unmatchedValues={unmatchedValues(columns, fields, ownReasons)}
      choices={answers.choices}
      canAddOptions={canCreate}
      onchange={(index, target) =>
        onmatch(assignTarget(columns, index, target))}
      onchoose={(choices) => onanswer({ choices })}
      onoptionadded={onfieldupdated}
    />
  </div>

  <div
    class="sticky bottom-0 z-10 -mx-1 flex items-center justify-between gap-3 border-t bg-background px-1 py-3"
  >
    <Button variant="secondary" onclick={onback}>Back</Button>
    <div class="flex min-w-0 items-center gap-3">
      {#if hint}
        <p
          id="csv-next-hint"
          class="text-right text-xs text-muted-foreground text-balance"
        >
          {hint}
        </p>
      {/if}
      <Button
        onclick={onnext}
        loading={reading}
        disabled={hint !== null}
        aria-describedby={hint ? 'csv-next-hint' : undefined}
      >
        Next
      </Button>
    </div>
  </div>
</div>

{#if canCreate}
  <CreateFieldsModal
    bind:open={creating}
    suggestions={unmatched.map(({ index, name, values }) => ({
      id: index,
      label: name,
      type: suggestFieldType(values, table.separator),
      types: NEW_FIELD_TYPES,
      sample: values.slice(0, 3).join(' · '),
      toField: ({ label, type, entityType }) => ({
        entityType,
        label,
        fieldType: type,
      }),
    }))}
    asksOwner
    oncreated={onfieldscreated}
  />
{/if}
