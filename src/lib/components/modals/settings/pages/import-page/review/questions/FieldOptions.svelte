<script lang="ts">
  import OptionMatches from '../../csv/columns/OptionMatches.svelte';
  import type { ImportSession } from '../../import-session.svelte';

  import Fold from './Fold.svelte';

  import { page } from '$app/state';
  import { hasClientPermission } from '#lib/authorization/permissions.ts';
  import type { MissingOptions } from '#lib/import/backup-fields/model.ts';
  import { fieldOptions } from '#lib/import/csv/read-custom-values.ts';
  import { pluralize } from '#lib/utils/index.ts';

  /** Values in a backup that a select field here doesn't have as options. */
  let {
    session,
    unmatched,
  }: { session: ImportSession; unmatched: MissingOptions } = $props();

  const { id, field, values, flights } = $derived(unmatched);
  const choices = $derived(session.fieldChoices[id] ?? {});
  /** Too late for an answer, but the list still says what was left out. */
  const isSettled = $derived(
    flights.every((index) => session.run.saved.has(index)),
  );
  const open = $derived(
    values.filter((value) => !Object.hasOwn(choices, value)).length,
  );
  const note = $derived.by(() => {
    if (!open) return 'All of them are answered';
    return isSettled ? 'Left empty' : 'Left empty, unless you choose';
  });
</script>

<Fold
  title="{field.label}: {values.length.toLocaleString()} {pluralize(
    values.length,
    'value',
  )} {values.length === 1 ? "isn't" : "aren't"} an option here"
  {note}
  isWarning={open > 0}
>
  <div inert={isSettled}>
    <OptionMatches
      unmatched={{
        column: { name: field.label },
        field,
        options: fieldOptions(field),
        values,
      }}
      {choices}
      canAdd={hasClientPermission(
        page.data.authorization,
        'custom_fields.manage',
      )}
      onchoose={(chosen) => session.chooseOptions(id, chosen)}
      onadded={session.useNewFields}
    />
  </div>
</Fold>
