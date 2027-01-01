<script lang="ts">
  import { ArrowLeft, Check, Copy, ExternalLink } from '@o7/icon/lucide';
  import { onMount } from 'svelte';
  import { toast } from 'svelte-sonner';

  import SourceIcon from '../SourceIcon.svelte';

  import { Button } from '#lib/components/ui/button/index.ts';
  import { csvTemplate } from '#lib/import/csv/template.ts';
  import { loadCustomFields } from '#lib/import/load-custom-fields.ts';
  import { EXPORT_STEPS } from '#lib/import/sources/export-steps.ts';
  import { sourceOf, type SourceValue } from '#lib/import/sources/sources.ts';

  let { source, onback }: { source: SourceValue; onback: () => void } =
    $props();

  const { steps, site, code, note, docs } = $derived(EXPORT_STEPS[source]);

  let title = $state<HTMLElement>();
  onMount(() => title?.focus({ preventScroll: true }));

  let codeBlock = $state<HTMLElement>();
  let copied = $state(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code!);
      copied = true;
      setTimeout(() => (copied = false), 2000);
    } catch {
      // Browsers only let a page copy over HTTPS.
      getSelection()?.selectAllChildren(codeBlock!);
      toast.info('Your browser blocked copying. The code is selected for you.');
    }
  };

  // The link only works once it has the custom fields, or they'd be missing.
  let templateUrl = $state<string>();
  $effect(() => {
    if (source !== 'csv') return;
    loadCustomFields().then(
      (fields) => {
        templateUrl = `data:text/csv;charset=utf-8,${encodeURIComponent(csvTemplate(fields))}`;
      },
      () => toast.error('Failed to load your custom fields'),
    );
  });
</script>

{#snippet outsideLink(href: string, label: string)}
  <a
    {href}
    target="_blank"
    rel="noopener noreferrer"
    class="inline-flex items-center gap-1 text-blue-500 underline-offset-4 hover:underline"
  >
    {label}
    <ExternalLink size={13} />
  </a>
{/snippet}

<section class="space-y-4" aria-labelledby="export-steps">
  <div class="flex items-center gap-2">
    <Button
      variant="ghost"
      size="icon"
      class="-ml-2"
      aria-label="All sources"
      onclick={onback}
    >
      <ArrowLeft size={18} />
    </Button>
    <SourceIcon {source} class="size-8" />
    <h3
      bind:this={title}
      id="export-steps"
      tabindex="-1"
      class="ml-1 text-sm font-medium outline-none"
    >
      {sourceOf(source).name}
    </h3>
  </div>
  <div class="space-y-3 text-sm">
    {#if note}
      <p class="text-pretty text-muted-foreground">{note}</p>
    {/if}
    {#if steps.length}
      <ol class="space-y-2">
        {#each steps as step, index (step)}
          <li class="grid grid-cols-[1rem_minmax(0,1fr)] gap-x-2">
            <span
              class="text-right tabular-nums text-muted-foreground"
              aria-hidden="true"
            >
              {index + 1}
            </span>
            <span class="text-pretty">{step}</span>
          </li>
        {/each}
      </ol>
    {/if}
    {#if code}
      <div class="ml-6 overflow-hidden rounded-md border bg-muted/40">
        <pre
          bind:this={codeBlock}
          class="max-h-20 overflow-hidden px-3 py-2 font-mono text-[11px] leading-4 text-muted-foreground mask-b-from-40%">{code}</pre>
        <Button
          variant="ghost"
          size="sm"
          class="w-full rounded-none border-t"
          onclick={copy}
        >
          {#if copied}
            <Check size={14} />
            Copied
          {:else}
            <Copy size={14} />
            Copy the code
          {/if}
        </Button>
      </div>
    {/if}
    <p class={['flex flex-wrap gap-x-5 gap-y-2', steps.length && 'ml-6']}>
      {#if site}
        {@render outsideLink(site.href, `Open ${site.label}`)}
      {:else if source === 'csv'}
        <a
          href={templateUrl}
          download="airtrail-template.csv"
          class="text-blue-500 underline-offset-4 hover:underline"
        >
          Download an empty template
        </a>
      {/if}
      {#if docs}
        {@render outsideLink(
          `https://airtrail.johan.ohly.dk/docs/features/import#${docs}`,
          'What to know before you import',
        )}
      {/if}
    </p>
  </div>
</section>
