<script lang="ts">
  import { LoaderCircle, Upload } from '@o7/icon/lucide';

  import { FILE_TYPES, type ImportFile } from '../import-file.svelte';

  import ExportSteps from './ExportSteps.svelte';
  import SourceButtons from './SourceButtons.svelte';

  import { sourceOf, type SourceValue } from '#lib/import/sources/sources.ts';
  import { cn } from '#lib/utils/index.ts';

  let {
    isReading,
    failed,
    isOver,
    onfiles,
    onreset,
  }: {
    isReading: boolean;
    /** A file without flights, which leaves the user here. */
    failed: ImportFile | undefined;
    /** Files are being dragged over the page. */
    isOver: boolean;
    onfiles: (files: File[]) => void;
    /** Forgets the file that failed. */
    onreset: () => void;
  } = $props();

  let asked = $state<SourceValue | null>(null);
  let left = $state<SourceValue | null>(null);
  // An Excel file needs the steps for a spreadsheet, not the list of apps.
  const shown = $derived(asked ?? failed?.help ?? null);
  const extension = $derived(shown && sourceOf(shown).extension);

  const back = () => {
    left = shown;
    asked = null;
    if (failed) onreset();
  };
</script>

<label
  class={cn(
    'flex min-h-48 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-zinc-300 px-4 py-6 text-center transition-colors hover:bg-card-hover has-focus-visible:ring-2 has-focus-visible:ring-ring max-sm:min-h-36 dark:border-zinc-700 dark:hover:bg-dark-2',
    failed && 'border-destructive dark:border-destructive',
    isOver && 'border-primary bg-primary/5 dark:border-primary',
  )}
>
  {#if isReading}
    <LoaderCircle
      size={20}
      class="mb-1 animate-spin text-muted-foreground motion-reduce:animate-none"
    />
    <span class="text-sm font-medium" role="status">Reading your files</span>
  {:else}
    <Upload size={20} class="mb-1 text-muted-foreground" />
    {#if failed}
      <span
        class="max-w-full text-sm font-medium text-balance [overflow-wrap:anywhere]"
        role="alert"
      >
        {failed.name}: {failed.problem}
      </span>
      <span class="max-w-sm text-xs text-muted-foreground text-balance">
        {shown
          ? 'The steps are below.'
          : 'Choose where it is from to see which file to export.'}
      </span>
    {:else}
      <span class="text-sm font-medium">
        <span class="max-md:hidden">
          {extension
            ? `Drop the ${extension} file here`
            : 'Drop your files here'}
        </span>
        <span class="md:hidden">
          {extension ? `Choose the ${extension} file` : 'Choose your files'}
        </span>
      </span>
      {#if !shown}
        <span class="max-w-sm text-xs text-muted-foreground text-balance">
          AirTrail sees which app they're from. Spreadsheets work too, saved as
          CSV.
        </span>
      {/if}
    {/if}
  {/if}
  <!-- Emptied first, or choosing the same file again would do nothing. -->
  <input
    type="file"
    multiple
    class="sr-only"
    accept={FILE_TYPES}
    onclick={(event) => (event.currentTarget.value = '')}
    onchange={(event) => onfiles([...(event.currentTarget.files ?? [])])}
  />
</label>

{#if shown}
  {#key shown}
    <ExportSteps source={shown} onback={back} />
  {/key}
{:else}
  <SourceButtons focused={left} onchoose={(source) => (asked = source)} />
{/if}
