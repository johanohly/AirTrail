<script lang="ts">
  import { CircleAlert } from '@o7/icon/lucide';

  import CreateFieldsModal from '../../fields/CreateFieldsModal.svelte';
  import type { ImportSession } from '../../import-session.svelte';

  import { page } from '$app/state';
  import { hasClientPermission } from '#lib/authorization/permissions.ts';
  import { Button } from '#lib/components/ui/button/index.ts';
  import type { MissingField } from '#lib/import/backup-fields/model.ts';
  import {
    describeSettings,
    newFieldFrom,
  } from '#lib/import/backup-fields/new-field.ts';
  import type { FieldType } from '#lib/utils/custom-fields.ts';
  import { pluralize } from '#lib/utils/index.ts';

  /** Custom fields of a backup that don't exist here. */
  let {
    session,
    missing,
  }: { session: ImportSession; missing: MissingField[] } = $props();

  const SHOWN = 5;
  let creating = $state(false);

  const canCreate = $derived(
    hasClientPermission(page.data.authorization, 'custom_fields.manage'),
  );
  const places = $derived([
    ...new Set(missing.flatMap(({ flights }) => flights)),
  ]);
  /** Flights that are saved don't get the values of a field created later. */
  const isSettled = $derived(
    places.some((index) => session.run.saved.has(index)),
  );
  const count = $derived(
    `${missing.length.toLocaleString()} custom ${pluralize(missing.length, 'field')}`,
  );
  const title = $derived.by(() => {
    const isOne = missing.length === 1;
    if (isSettled) return `${count} ${isOne ? 'was' : 'were'} left out`;
    return canCreate
      ? `Create ${count} from the backup?`
      : `${count} ${isOne ? "doesn't" : "don't"} exist here`;
  });
  const names = $derived.by(() => {
    const labels = missing.map(({ definition }) => definition.label);
    const more = labels.length - SHOWN;
    // The window to create them lists them all, but not everyone has it.
    return canCreate && !isSettled && more > 1
      ? `${labels.slice(0, SHOWN).join(', ')} and ${more.toLocaleString()} more`
      : labels.join(', ');
  });
  const usage = $derived.by(() => {
    const flights = `${places.length.toLocaleString()} ${pluralize(places.length, 'flight')}`;
    const uses = places.length === 1 ? 'uses' : 'use';
    const them = missing.length === 1 ? 'it' : 'them';
    if (isSettled)
      return `${flights} ${uses} ${them}. To restore the values, create ${them} and import the backup again`;
    return canCreate
      ? `${flights} ${uses} ${them}. Without ${them}, the values are left out`
      : `${flights} ${uses} ${them}. The values are left out, as your role can't create custom fields`;
  });

  const noteFor = ({
    definition,
    isDefaultUnknown,
    defaultText,
  }: MissingField) => {
    if (!definition.active) return 'This field was turned off in the backup';
    return isDefaultUnknown
      ? `Created without its default, as AirTrail doesn't know ${defaultText}`
      : undefined;
  };
  const suggestions = $derived(
    missing.map((field, id) => ({
      id,
      label: field.definition.label,
      type: field.definition.fieldType,
      types: field.types,
      sample: field.samples.join(' · '),
      settings: (type: FieldType) => describeSettings(field, type),
      note: noteFor(field),
      group:
        field.definition.entityType === 'flight'
          ? 'Flight fields'
          : 'Passenger fields',
      isOptional: !field.definition.active,
      toField: (chosen: { label: string; type: FieldType }) =>
        newFieldFrom(field, chosen),
    })),
  );
</script>

<div
  class="grid items-start gap-x-4 gap-y-3 p-4 sm:grid-cols-[minmax(0,1fr)_auto]"
  role="group"
  aria-label="Custom fields"
>
  <div class="flex items-start gap-3">
    <CircleAlert
      size={18}
      class="mt-0.5 shrink-0 text-amber-600 dark:text-amber-500"
    />
    <div class="min-w-0">
      <p class="text-sm font-medium tabular-nums">{title}</p>
      <p class="text-sm [overflow-wrap:anywhere]">{names}</p>
      <p class="text-xs tabular-nums text-muted-foreground text-pretty">
        {usage}
      </p>
    </div>
  </div>
  {#if canCreate && !isSettled}
    <Button
      variant="outline"
      size="sm"
      class="max-sm:ml-[30px] max-sm:justify-self-start"
      onclick={() => (creating = true)}
    >
      Create {pluralize(missing.length, 'field')}
    </Button>
  {/if}
</div>

{#if canCreate}
  <CreateFieldsModal
    bind:open={creating}
    {suggestions}
    oncreated={session.useNewFields}
  />
{/if}
