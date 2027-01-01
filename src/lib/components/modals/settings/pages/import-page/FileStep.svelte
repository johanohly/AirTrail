<script lang="ts">
  import { Upload } from '@o7/icon/lucide';
  import { toast } from 'svelte-sonner';

  import { loadCustomFields } from './csv/load-custom-fields';

  import { Card } from '#lib/components/ui/card/index.ts';
  import { Button } from '#lib/components/ui/button/index.ts';
  import { csvTemplate } from '#lib/import/csv/template.ts';
  import { cn } from '#lib/utils/index.ts';

  let {
    files = $bindable(null),
    fileError = null,
    validateFile,
    isCsv = false,
    canNext = false,
    onback,
    onnext,
  }: {
    files?: FileList | null;
    fileError?: string | null;
    validateFile: () => void;
    /** For any CSV file, rather than the export of an app. */
    isCsv?: boolean;
    canNext?: boolean;
    onback?: () => void;
    onnext?: () => void;
  } = $props();

  // The link only works once it has the custom fields, or they'd be missing.
  let templateUrl = $state<string>();
  $effect(() => {
    if (!isCsv) return;
    loadCustomFields().then(
      (fields) => {
        templateUrl = `data:text/csv;charset=utf-8,${encodeURIComponent(csvTemplate(fields))}`;
      },
      () => toast.error('Failed to load your custom fields'),
    );
  });

  // Browsers report no change when the same file is picked again, even after it
  // was edited, and refuse to read the version picked first.
  const clearFile = (event: { currentTarget: HTMLInputElement }) => {
    event.currentTarget.value = '';
    files = null;
  };
</script>

<div class="space-y-2">
  <h3 class="text-sm font-medium">Upload file</h3>
  <label for="file" class="block">
    <Card
      class={cn(
        'cursor-pointer py-12 border-2 border-dashed flex flex-col items-center hover:bg-card-hover dark:hover:bg-dark-2',
        { 'border-destructive': fileError },
      )}
    >
      <Upload />
      {#if fileError}
        {fileError}
      {:else}
        {files?.[0]?.name ?? 'Upload file'}
      {/if}
    </Card>
  </label>
  {#if isCsv}
    <p class="text-xs text-muted-foreground text-pretty">
      One row per flight. Save Excel, Numbers and Google Sheets files as CSV
      first. Starting from scratch?
      <a
        href={templateUrl}
        download="airtrail-template.csv"
        class="text-blue-500 underline"
      >
        Download an empty template
      </a> with every field, including your custom fields.
    </p>
  {:else}
    <p class="text-xs text-muted-foreground">Supported: CSV, TXT, JSON, ICS.</p>
  {/if}
</div>
<input
  onclick={clearFile}
  onchange={validateFile}
  id="file"
  name="file"
  type="file"
  accept={isCsv ? '.csv,.tsv,.txt' : '.csv,.txt,.json,.ics'}
  bind:files
  class="hidden"
/>
<div class="mt-4 flex justify-between">
  <Button variant="secondary" onclick={() => onback?.()}>Back</Button>
  <Button onclick={() => onnext?.()} disabled={!canNext}>Next</Button>
</div>
