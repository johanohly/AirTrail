<script lang="ts">
  import { Check, ChevronsUpDown } from '@o7/icon/lucide';

  import * as Command from '#lib/components/ui/command/index.ts';
  import * as Popover from '#lib/components/ui/popover/index.ts';
  import {
    COLUMN_GROUPS,
    FLIGHT_COLUMNS,
  } from '#lib/import/csv/flight-columns.ts';
  import {
    customTarget,
    takesSeveral,
    type ColumnTarget,
    type CsvColumn,
  } from '#lib/import/csv/match-columns.ts';
  import type { CsvInput } from '#lib/import/csv/read-flights.ts';
  import { plainText } from '#lib/import/csv/read-values.ts';
  import { FIELD_TYPE_LABELS } from '#lib/utils/custom-fields.ts';
  import { cn } from '#lib/utils/index.ts';

  let {
    column,
    columns,
    fields,
    onchange,
  }: {
    column: CsvColumn;
    columns: CsvColumn[];
    fields: CsvInput['fields'];
    onchange: (target: ColumnTarget | null) => void;
  } = $props();

  type Choice = {
    target: ColumnTarget;
    label: string;
    hint?: string;
    /** What files call it, to find the note as `Remarks`. */
    names?: readonly string[];
  };

  let open = $state(false);
  /** The highlighted choice, which starts at the current one. */
  let highlighted = $state('');

  const customChoices = (entityType: 'flight' | 'flight_passenger') =>
    fields
      .filter((field) => field.entityType === entityType)
      .map((field) => ({
        target: customTarget(field),
        label: field.label,
        hint: FIELD_TYPE_LABELS[field.fieldType],
      }));
  const groups = $derived<{ heading: string; choices: Choice[] }[]>(
    [
      { heading: 'Custom fields', choices: customChoices('flight') },
      {
        heading: 'Custom passenger fields',
        choices: customChoices('flight_passenger'),
      },
      ...COLUMN_GROUPS.map((group) => ({
        heading: group,
        choices: FLIGHT_COLUMNS.filter((field) => field.group === group).map(
          ({ id, label, names }) => ({ target: id, label, names }),
        ),
      })),
    ].filter(({ choices }) => choices.length),
  );
  const label = $derived(
    groups
      .flatMap(({ choices }) => choices)
      .find(({ target }) => target === column.target)?.label ?? 'Not imported',
  );

  const usedBy = (target: ColumnTarget | null) =>
    target === null || takesSeveral(target)
      ? undefined
      : columns.find(
          (other) => other.target === target && other.index !== column.index,
        )?.name;

  const search = (_: string, text: string, names: string[] = []) => {
    const wanted = plainText(text);
    const [label = '', ...others] = names.map(plainText);
    if (label.startsWith(wanted)) return 1;
    if (label.includes(wanted)) return 0.8;
    return others.some((name) => name.startsWith(wanted)) ? 0.5 : 0;
  };

  const choose = (target: ColumnTarget | null) => {
    open = false;
    onchange(target);
  };
</script>

{#snippet item(
  target: ColumnTarget | null,
  text: string,
  hint?: string,
  names: readonly string[] = [],
)}
  {@const other = usedBy(target)}
  <Command.Item
    value={target ?? 'none'}
    keywords={[text, ...names]}
    onSelect={() => choose(target)}
    class="gap-2"
  >
    <span class="truncate">{text}</span>
    {#if column.target === target}
      <Check size={16} class="ml-auto shrink-0 text-muted-foreground" />
    {:else if other || hint}
      <span
        class="ml-auto max-w-[50%] shrink-0 truncate pl-2 text-xs text-muted-foreground"
      >
        {other ? `Used by “${other}”` : hint}
      </span>
    {/if}
  </Command.Item>
{/snippet}

<Popover.Root
  bind:open
  onOpenChange={(isOpen) => {
    if (isOpen) highlighted = column.target ?? 'none';
  }}
>
  <Popover.Trigger
    aria-label={`${column.name}: ${label}`}
    class={cn(
      'border-input dark:bg-input/30 dark:hover:bg-input/50 shadow-xs flex h-9 w-full min-w-0 items-center justify-between gap-2 rounded-md border bg-transparent px-3 text-left text-sm outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50',
      { 'text-muted-foreground': !column.target },
    )}
  >
    <span class="truncate">{label}</span>
    <ChevronsUpDown size={16} class="shrink-0 opacity-50" />
  </Popover.Trigger>
  <Popover.Content class="w-(--bits-popover-anchor-width) min-w-64 p-0">
    <Command.Root bind:value={highlighted} filter={search}>
      <Command.Input
        placeholder="Search fields..."
        class="h-9"
        aria-label={`Field for ${column.name}`}
      />
      <Command.List class="max-h-72">
        <Command.Empty>No field with that name.</Command.Empty>
        <Command.Group>
          {@render item(null, 'Not imported')}
        </Command.Group>
        {#each groups as { heading, choices } (heading)}
          <Command.Group {heading}>
            {#each choices as choice (choice.target)}
              {@render item(
                choice.target,
                choice.label,
                choice.hint,
                choice.names,
              )}
            {/each}
          </Command.Group>
        {/each}
      </Command.List>
    </Command.Root>
  </Popover.Content>
</Popover.Root>
