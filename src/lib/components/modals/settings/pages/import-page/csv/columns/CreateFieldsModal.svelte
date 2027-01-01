<script lang="ts" module>
  import type { FieldType as Type } from '#lib/utils/custom-fields.ts';

  /** A custom field to create, as the file suggests it. */
  export type FieldSuggestion<Id> = {
    id: Id;
    label: string;
    type: Type;
    /** The types to choose from. */
    types: readonly Type[];
    sample: string;
    /** What is different from the field in the file. */
    note?: string;
    /** A heading for the fields that share it. */
    group?: string;
    /** Only created when the user asks for it. */
    isOptional?: boolean;
  };
</script>

<script lang="ts" generics="Id extends string | number">
  import { SlidersHorizontal } from '@o7/icon/lucide';
  import { untrack } from 'svelte';
  import { toast } from 'svelte-sonner';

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
  import type { NewCustomField } from '#lib/zod/custom-field.ts';

  let {
    open = $bindable(false),
    suggestions,
    asksOwner = false,
    toField,
    oncreated,
  }: {
    open?: boolean;
    suggestions: FieldSuggestion<Id>[];
    /** The file doesn't say whether the fields are for flights or passengers. */
    asksOwner?: boolean;
    toField: (
      id: Id,
      chosen: { label: string; type: FieldType; entityType: EntityType },
    ) => NewCustomField;
    /** With the fields that were created, by the id of their suggestion. */
    oncreated: (created: Map<Id, CustomFieldDefinition>) => void;
  } = $props();

  type Draft = FieldSuggestion<Id> & { create: boolean };

  let entityType = $state<EntityType>('flight');
  let saving = $state(false);
  let drafts = $state<Draft[]>([]);

  const draftsFor = (from: FieldSuggestion<Id>[]): Draft[] =>
    from.map((suggestion, position) => ({
      ...suggestion,
      label: suggestion.label.slice(0, MAX_CUSTOM_FIELD_LABEL_LENGTH),
      create: !suggestion.isOptional && position < MAX_NEW_CUSTOM_FIELDS,
    }));
  $effect(() => {
    if (open) untrack(() => (drafts = draftsFor(suggestions)));
  });
  const groups = $derived([...Map.groupBy(drafts, ({ group }) => group)]);

  const chosen = $derived(drafts.filter(({ create }) => create));
  const hasUnnamed = $derived(chosen.some(({ label }) => !label.trim()));

  const save = async () => {
    saving = true;
    // The choice can still change while the fields are being created.
    const sent = chosen;
    try {
      const created = await api.customField.createDefinitions.mutate(
        sent.map(({ id, label, type }) =>
          toField(id, { label: label.trim(), type, entityType }),
        ),
      );
      // They come back in the order they were sent.
      oncreated(new Map(sent.map(({ id }, index) => [id, created[index]!])));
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
      {#if asksOwner}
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
      {/if}
      {#each groups as [group, own] (group)}
        <div class="space-y-2">
          {#if group}<h3 class="text-sm font-medium">{group}</h3>{/if}
          <ul class="divide-y rounded-lg border">
            {#each own as draft (draft.id)}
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
                  {#if draft.types.length > 1}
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
                        {#each draft.types as type (type)}
                          <Select.Item
                            value={type}
                            label={FIELD_TYPE_LABELS[type]}
                          />
                        {/each}
                      </Select.Content>
                    </Select.Root>
                  {:else}
                    <span
                      class={[
                        'px-px text-sm sm:px-3',
                        !draft.create && 'opacity-50',
                      ]}
                    >
                      {FIELD_TYPE_LABELS[draft.type]}
                    </span>
                  {/if}
                </div>
                <p
                  class="col-start-2 truncate px-px text-xs tabular-nums text-muted-foreground sm:col-end-4"
                >
                  {draft.sample}
                </p>
                {#if draft.note}
                  <p class="col-start-2 px-px text-xs text-pretty sm:col-end-4">
                    {draft.note}
                  </p>
                {/if}
              </li>
            {/each}
          </ul>
        </div>
      {/each}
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
