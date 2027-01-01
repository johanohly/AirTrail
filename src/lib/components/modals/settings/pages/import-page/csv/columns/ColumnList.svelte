<script lang="ts">
  import ColumnPicker from './ColumnPicker.svelte';
  import OptionMatches from '../../fields/OptionMatches.svelte';

  import { Card } from '#lib/components/ui/card/index.ts';
  import type {
    ColumnTarget,
    CsvColumn,
  } from '#lib/import/csv/match-columns.ts';
  import type { UnmatchedValues } from '#lib/import/csv/open-questions.ts';
  import type { OptionChoices } from '#lib/import/csv/value-options.ts';
  import type { CsvInput } from '#lib/import/csv/read-flights.ts';
  import type { CustomFieldDefinition } from '#lib/utils/custom-fields.ts';

  let {
    shown,
    columns,
    fields,
    unmatchedValues,
    choices,
    canAddOptions,
    onchange,
    onchoose,
    onoptionadded,
  }: {
    shown: CsvColumn[];
    columns: CsvColumn[];
    fields: CsvInput['fields'];
    unmatchedValues: UnmatchedValues[];
    choices: Record<string, OptionChoices>;
    canAddOptions: boolean;
    onchange: (index: number, target: ColumnTarget | null) => void;
    onchoose: (choices: Record<string, OptionChoices>) => void;
    onoptionadded: (field: CustomFieldDefinition) => void;
  } = $props();

  const SAMPLES = 3;
</script>

{#if shown.length}
  <Card class="divide-y overflow-hidden p-0">
    {#each shown as column (column.index)}
      {@const unmatched = unmatchedValues.find(
        (entry) => entry.column.index === column.index,
      )}
      <div class="px-3 py-2.5">
        <div
          class="grid gap-x-4 gap-y-2 min-[440px]:grid-cols-2 min-[440px]:items-center"
        >
          <div class="min-w-0">
            <p class="truncate text-sm font-medium" title={column.name}>
              {column.name}
            </p>
            <p class="truncate text-xs tabular-nums text-muted-foreground">
              {column.values.slice(0, SAMPLES).join(' · ') ||
                'Empty in every row'}
            </p>
          </div>
          <ColumnPicker
            {column}
            {columns}
            {fields}
            onchange={(target) => onchange(column.index, target)}
          />
        </div>
        {#if unmatched}
          {@const target = column.target!}
          <OptionMatches
            name={column.name}
            {unmatched}
            choices={choices[target] ?? {}}
            canAdd={canAddOptions}
            onchoose={(chosen) => onchoose({ ...choices, [target]: chosen })}
            onadded={onoptionadded}
          />
        {/if}
      </div>
    {/each}
  </Card>
{:else}
  <Card class="p-4 text-sm text-muted-foreground">
    Every column is imported.
  </Card>
{/if}
