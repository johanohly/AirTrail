<script lang="ts">
  import { toast } from 'svelte-sonner';

  import { Button } from '#lib/components/ui/button/index.ts';
  import * as Select from '#lib/components/ui/select/index.ts';
  import type { UnmatchedValues } from '#lib/import/csv/open-questions.ts';
  import type { OptionChoices } from '#lib/import/csv/read-custom-values.ts';
  import { api } from '#lib/trpc/index.ts';
  import { invalidateCustomFields } from '#lib/trpc/invalidation.ts';
  import { normalizeOptions } from '#lib/utils/custom-fields.ts';
  import { getErrorText } from '#lib/utils/error.ts';
  import { pluralize } from '#lib/utils/index.ts';

  let {
    unmatched,
    choices,
    canAdd,
    onchoose,
    onadded,
  }: {
    unmatched: UnmatchedValues;
    choices: OptionChoices;
    canAdd: boolean;
    onchoose: (choices: OptionChoices) => void;
    onadded: () => Promise<void>;
  } = $props();

  // An option can be any text, so these can't be mistaken for one.
  const LEAVE_EMPTY = 'empty';
  const ADD = 'add';
  const optionKey = (value: string) => `option:${value}`;

  const SHOWN = 5;
  let showsAll = $state(false);
  let adding = $state(false);

  const { column, field, options, values } = $derived(unmatched);
  const shown = $derived(showsAll ? values : values.slice(0, SHOWN));
  const chosen = (text: string) =>
    Object.hasOwn(choices, text) ? choices[text] : undefined;
  const label = (text: string) => {
    const value = chosen(text);
    if (value === undefined) return 'Choose an option';
    if (value === null) return 'Leave empty';
    return options.find((option) => option.value === value)?.label ?? value;
  };

  const addOption = async (text: string) => {
    if (!field) return;
    adding = true;
    try {
      // Someone else can have changed the field since the file was opened.
      const current = (
        await api.customField.listDefinitions.query({
          entityType: field.entityType,
        })
      ).find(({ id }) => id === field.id);
      if (!current) throw new Error('The custom field was deleted');
      const existing = normalizeOptions(current.options);
      if (!existing.includes(text)) {
        await api.customField.updateDefinition.mutate({
          id: current.id,
          entityType: current.entityType,
          key: current.key,
          label: current.label,
          description: current.description,
          fieldType: current.fieldType,
          required: current.required,
          active: current.active,
          order: current.order,
          options: [...existing, text],
          defaultValue: current.defaultValue,
          validationJson: current.validationJson as Record<
            string,
            never
          > | null,
        });
      }
      invalidateCustomFields();
      await onadded();
      toast.success(`Added “${text}” to ${current.label}`);
    } catch (error) {
      toast.error(getErrorText(error) || 'Failed to add the option');
      console.error(error);
    } finally {
      adding = false;
    }
  };

  const choose = (text: string, key: string) => {
    if (key === ADD) return void addOption(text);
    onchoose({
      ...choices,
      [text]: key === LEAVE_EMPTY ? null : key.slice(optionKey('').length),
    });
  };
  const selected = (text: string) => {
    const value = chosen(text);
    if (value === undefined) return '';
    return value === null ? LEAVE_EMPTY : optionKey(value);
  };
</script>

<div class="mt-2.5 space-y-2 rounded-md border bg-muted/40 p-2.5">
  <p class="text-xs text-muted-foreground text-pretty">
    {values.length}
    {pluralize(values.length, 'value')}
    {values.length === 1 ? "isn't" : "aren't"} an option. Match
    {values.length === 1 ? 'it' : 'them'} here, or the field stays empty.
  </p>
  <ul class="space-y-2">
    {#each shown as text (text)}
      <li class="grid items-center gap-x-4 gap-y-1 min-[440px]:grid-cols-2">
        <span class="min-w-0 text-sm [overflow-wrap:anywhere]">{text}</span>
        <Select.Root
          type="single"
          value={selected(text)}
          onValueChange={(key) => choose(text, key)}
          disabled={adding}
        >
          <Select.Trigger
            size="sm"
            class="bg-background"
            aria-label={`${column.name}, ${text}: ${label(text)}`}
          >
            <span
              class={['truncate', !chosen(text) && 'text-muted-foreground']}
            >
              {label(text)}
            </span>
          </Select.Trigger>
          <Select.Content>
            <Select.Item value={LEAVE_EMPTY} label="Leave empty" />
            {#each options as option (option.value)}
              <Select.Item
                value={optionKey(option.value)}
                label={option.label}
              />
            {/each}
            {#if canAdd && field}
              <Select.Item value={ADD} label={`Add “${text}” as an option`} />
            {/if}
          </Select.Content>
        </Select.Root>
      </li>
    {/each}
  </ul>
  {#if values.length > shown.length}
    <Button variant="ghost" size="sm" onclick={() => (showsAll = true)}>
      Show {values.length - shown.length} more
    </Button>
  {/if}
</div>
