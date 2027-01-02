<script lang="ts">
  import { Info } from '@o7/icon/lucide';

  import * as Alert from '#lib/components/ui/alert/index.ts';
  import { Button } from '#lib/components/ui/button/index.ts';
  import type { CsvColumn } from '#lib/import/csv/match-columns.ts';
  import { pluralize } from '#lib/utils/index.ts';

  let {
    columns,
    canCreate,
    oncreate,
    onnote,
  }: {
    columns: CsvColumn[];
    canCreate: boolean;
    oncreate: () => void;
    onnote: () => void;
  } = $props();

  const MAX_NAMES = 12;
  const names = $derived.by(() => {
    const shown = columns.slice(0, MAX_NAMES).map(({ name }) => name);
    const more = columns.length - shown.length;
    return shown.join(', ') + (more ? ` and ${more} more` : '');
  });
</script>

<Alert.Root variant="info" role="status">
  <Info />
  <Alert.Description class="min-w-0">
    <p class="font-medium text-foreground">
      {columns.length}
      {pluralize(columns.length, 'column')} won't be imported
    </p>
    <p class="mt-0.5 text-pretty [overflow-wrap:anywhere]">
      AirTrail has no field for {names}.
      {#if canCreate}
        Create custom fields to keep {columns.length === 1 ? 'it' : 'them'}.
      {:else}
        Only an administrator can create custom fields. Add the values to the
        flight's note for now, or ask for the fields and import this file again
        later: AirTrail then fills them in.
      {/if}
    </p>
    <div class="mt-2.5 flex flex-wrap gap-2">
      {#if canCreate}
        <Button size="sm" onclick={oncreate}>Create custom fields</Button>
      {/if}
      <Button size="sm" variant="outline" onclick={onnote}>
        Add to the note
      </Button>
    </div>
  </Alert.Description>
</Alert.Root>
