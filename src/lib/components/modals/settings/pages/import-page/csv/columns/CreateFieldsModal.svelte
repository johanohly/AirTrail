<script lang="ts">
  import { SlidersHorizontal } from '@o7/icon/lucide';
  import { untrack } from 'svelte';
  import { toast } from 'svelte-sonner';

  import { newFieldKeys } from '../../../custom-fields-page/helpers';

  import { Button } from '#lib/components/ui/button/index.ts';
  import { Checkbox } from '#lib/components/ui/checkbox/index.ts';
  import { Input } from '#lib/components/ui/input/index.ts';
  import { Label } from '#lib/components/ui/label/index.ts';
  import {
    Modal,
    ModalBody,
    ModalBreadcrumbHeader,
    ModalFooter,
  } from '#lib/components/ui/modal/index.ts';
  import * as RadioGroup from '#lib/components/ui/radio-group/index.ts';
  import * as Select from '#lib/components/ui/select/index.ts';
  import {
    suggestFieldType,
    type CsvColumn,
  } from '#lib/import/csv/match-columns.ts';
  import { api } from '#lib/trpc/index.ts';
  import { invalidateCustomFields } from '#lib/trpc/invalidation.ts';
  import {
    FIELD_TYPE_LABELS,
    MAX_CUSTOM_FIELD_LABEL_LENGTH,
    MAX_NEW_CUSTOM_FIELDS,
    type CustomFieldDefinition,
    type EntityType,
    type FieldType,
  } from '#lib/utils/custom-fields.ts';
  import { getErrorText } from '#lib/utils/error.ts';
  import { pluralize } from '#lib/utils/index.ts';

  let {
    open = $bindable(false),
    columns,
    separator,
    oncreated,
  }: {
    open?: boolean;
    columns: CsvColumn[];
    separator: string;
    /** With the fields that were created, by the index of their column. */
    oncreated: (created: Map<number, CustomFieldDefinition>) => void;
  } = $props();

  /** A select field needs options first, and a file doesn't say which. */
  const TYPES: FieldType[] = [
    'text',
    'textarea',
    'number',
    'duration',
    'boolean',
    'date',
  ];

  type Draft = {
    column: number;
    create: boolean;
    label: string;
    sample: string;
    type: FieldType;
  };

  let entityType = $state<EntityType>('flight');
  let saving = $state(false);
  let drafts = $state<Draft[]>([]);

  const draftsFor = (from: CsvColumn[]): Draft[] =>
    from.map(({ index, name, values }, position) => ({
      column: index,
      create: position < MAX_NEW_CUSTOM_FIELDS,
      label: name.slice(0, MAX_CUSTOM_FIELD_LABEL_LENGTH),
      sample: values.slice(0, 3).join(' · '),
      type: suggestFieldType(values, separator),
    }));
  $effect(() => {
    if (open) untrack(() => (drafts = draftsFor(columns)));
  });

  const chosen = $derived(drafts.filter(({ create }) => create));
  const hasUnnamed = $derived(chosen.some(({ label }) => !label.trim()));

  const save = async () => {
    saving = true;
    try {
      const existing = await api.customField.listDefinitions.query({
        entityType,
        includeInactive: true,
      });
      const labels = chosen.map(({ label }) => label.trim());
      const keys = newFieldKeys(
        labels,
        existing.map(({ key }) => key),
      );
      const created = await api.customField.createDefinitions.mutate(
        chosen.map(({ type }, index) => ({
          entityType,
          key: keys[index]!,
          label: labels[index]!,
          fieldType: type,
        })),
      );
      const byKey = new Map(created.map((field) => [field.key, field]));
      oncreated(
        new Map(
          chosen.map(({ column }, index) => [column, byKey.get(keys[index]!)!]),
        ),
      );
      invalidateCustomFields();
      toast.success(
        `Created ${created.length} custom ${pluralize(created.length, 'field')}`,
      );
      open = false;
    } catch (error) {
      toast.error(getErrorText(error) || 'Failed to create the custom fields');
      console.error(error);
    } finally {
      saving = false;
    }
  };
</script>

<Modal
  bind:open
  dismissal="form"
  busy={saving}
  class="max-w-xl"
  dialogNoPadding
  drawerNoPadding
>
  <ModalBreadcrumbHeader
    section="Import"
    title="Create custom fields"
    icon={SlidersHorizontal}
  />
  <ModalBody>
    <div class="space-y-4">
      <p class="text-sm text-muted-foreground text-pretty">
        Everyone on this AirTrail gets these fields. You can change them later
        in Settings.
      </p>
      <RadioGroup.Root
        bind:value={entityType}
        aria-label="Fields belong to"
        class="gap-2.5"
      >
        <div class="flex items-center gap-2">
          <RadioGroup.Item value="flight" id="csv-belongs-flight" />
          <Label for="csv-belongs-flight" class="font-normal">
            The same for everyone on the flight
          </Label>
        </div>
        <div class="flex items-center gap-2">
          <RadioGroup.Item
            value="flight_passenger"
            id="csv-belongs-passenger"
          />
          <Label for="csv-belongs-passenger" class="font-normal">
            Separate for each passenger
          </Label>
        </div>
      </RadioGroup.Root>
      <ul class="divide-y rounded-lg border">
        {#each drafts as draft (draft.column)}
          <li
            class="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-1.5 px-3 py-2.5 sm:grid-cols-[auto_minmax(0,1fr)_9.5rem]"
          >
            <Checkbox
              bind:checked={draft.create}
              aria-label={`Create ${draft.label}`}
            />
            <Input
              bind:value={draft.label}
              aria-label="Name"
              maxlength={MAX_CUSTOM_FIELD_LABEL_LENGTH}
              disabled={!draft.create}
            />
            <div class="col-start-2 sm:col-start-3">
              <Select.Root
                type="single"
                value={draft.type}
                onValueChange={(type) => (draft.type = type as FieldType)}
              >
                <Select.Trigger
                  aria-label={`Type of ${draft.label}: ${FIELD_TYPE_LABELS[draft.type]}`}
                  disabled={!draft.create}
                >
                  {FIELD_TYPE_LABELS[draft.type]}
                </Select.Trigger>
                <Select.Content>
                  {#each TYPES as type (type)}
                    <Select.Item value={type} label={FIELD_TYPE_LABELS[type]} />
                  {/each}
                </Select.Content>
              </Select.Root>
            </div>
            <p
              class="col-start-2 truncate px-px text-xs tabular-nums text-muted-foreground sm:col-end-4"
            >
              {draft.sample}
            </p>
          </li>
        {/each}
      </ul>
    </div>
  </ModalBody>
  <ModalFooter>
    <Button variant="outline" disabled={saving} onclick={() => (open = false)}>
      Cancel
    </Button>
    <Button
      loading={saving}
      disabled={!chosen.length ||
        chosen.length > MAX_NEW_CUSTOM_FIELDS ||
        hasUnnamed}
      onclick={save}
    >
      Create {chosen.length}
      {pluralize(chosen.length, 'field')}
    </Button>
  </ModalFooter>
</Modal>
