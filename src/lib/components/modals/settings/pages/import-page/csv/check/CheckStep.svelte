<script lang="ts">
  import { CircleAlert } from '@o7/icon/lucide';

  import type { ImportRun } from '../../import-run.svelte';

  import FlightPreview from './FlightPreview.svelte';
  import RowProblems from './RowProblems.svelte';

  import { Button } from '#lib/components/ui/button/index.ts';
  import { Card } from '#lib/components/ui/card/index.ts';
  import { Checkbox } from '#lib/components/ui/checkbox/index.ts';
  import { Label } from '#lib/components/ui/label/index.ts';
  import type { CsvFlights, CsvSource } from '#lib/import/csv/read-flights.ts';
  import { pluralize } from '#lib/utils/index.ts';

  let {
    source,
    result,
    dedupe = $bindable(),
    run,
    onback,
    onimport,
  }: {
    source: CsvSource;
    result: CsvFlights;
    dedupe: boolean;
    run: ImportRun;
    onback: () => void;
    onimport: () => void;
  } = $props();

  const count = (value: number) => value.toLocaleString();
  const { flights, rowProblems } = $derived(result);
  const skipped = $derived(rowProblems.filter((p) => p.skipped).length);
  const leftOut = $derived(rowProblems.length - skipped);
  const summary = $derived(
    [
      skipped &&
        `${count(skipped)} ${pluralize(skipped, 'row')} can't be imported`,
      leftOut &&
        `${count(leftOut)} ${pluralize(leftOut, 'value')} can't be read`,
    ]
      .filter(Boolean)
      .join(', '),
  );
</script>

<div class="space-y-5 pt-2">
  {#if rowProblems.length}
    <Card class="p-4">
      <div class="flex items-start gap-3">
        <CircleAlert
          class="mt-0.5 shrink-0 text-amber-600 dark:text-amber-500"
          size={20}
        />
        <div class="min-w-0 flex-1">
          <p class="text-sm font-medium">{summary}</p>
          <p class="mb-1 mt-0.5 text-sm text-muted-foreground text-pretty">
            {flights.length
              ? 'Fix them in your file and upload it again, or import the rest now.'
              : 'Fix them in your file and upload it again.'}
          </p>
          <RowProblems problems={rowProblems} />
        </div>
      </div>
    </Card>
  {/if}

  {#if flights.length}
    <FlightPreview {source} {result} />

    <div class="flex items-start gap-2">
      <Checkbox
        id="csv-dedupe"
        bind:checked={dedupe}
        disabled={run.busy}
        aria-labelledby="csv-dedupe-label"
        aria-describedby="csv-dedupe-help"
      />
      <div class="space-y-0.5">
        <Label id="csv-dedupe-label" for="csv-dedupe">
          Skip flights you already have
        </Label>
        <p
          id="csv-dedupe-help"
          class="text-xs text-muted-foreground text-pretty"
        >
          Their empty fields are filled in from the file. Nothing is
          overwritten.
        </p>
      </div>
    </div>
  {/if}

  <div class="flex justify-between">
    <Button variant="secondary" onclick={onback} disabled={run.busy}>
      Back
    </Button>
    <Button onclick={onimport} disabled={!flights.length} loading={run.busy}>
      {#if run.progress}
        {count(run.progress.done)} of {count(run.progress.total)}
      {:else}
        Import {count(flights.length)}
        {pluralize(flights.length, 'flight')}
      {/if}
    </Button>
  </div>
</div>
