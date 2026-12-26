<script lang="ts">
  import { AeroDataBoxCredit } from '#lib/components/display/index.ts';
  import { Button } from '#lib/components/ui/button/index.ts';
  import {
    Modal,
    ModalBody,
    ModalHeader,
  } from '#lib/components/ui/modal/index.ts';
  import { cn } from '#lib/utils/index.ts';

  import type { MergeChoice, MergeChoices, MergeField } from './merge-fields';

  let {
    open = $bindable(false),
    fields,
    applied,
    onResolve,
    onCancel,
    source = 'lookup',
  }: {
    open?: boolean;
    /** Conflicting fields the user must resolve. */
    fields: MergeField[];
    /** Fetched values for fields that were empty, applied automatically. */
    applied: MergeField[];
    onResolve: (choices: MergeChoices) => void;
    onCancel: () => void;
    source?: 'lookup' | 'track';
  } = $props();

  const COPY = {
    lookup: {
      description:
        'Some values fetched from AeroDataBox conflict with the current values.',
      fetched: 'Fetched',
      useAll: 'Use all fetched',
      applied: 'Also filled in from the lookup',
    },
    track: {
      description:
        'The times detected from the track differ from the current values.',
      fetched: 'Track',
      useAll: 'Use all from track',
      applied: 'Also filled in from the track',
    },
  };
  const copy = $derived(COPY[source]);

  let choices = $state<MergeChoices>({});
  let resolved = $state(false);
  let wasOpen = $state(false);

  // Reset the picker for each conflict set or reopened modal. Only a modal that
  // was actually open can emit a cancellation.
  $effect(() => {
    if (open) {
      wasOpen = true;
      choices = Object.fromEntries(
        fields.map((field) => [field.key, 'fetched']),
      ) as MergeChoices;
      resolved = false;
      return;
    }
    if (!wasOpen) return;
    wasOpen = false;
    if (!resolved) onCancel();
  });

  const setAll = (choice: MergeChoice) => {
    choices = Object.fromEntries(
      fields.map((field) => [field.key, choice]),
    ) as MergeChoices;
  };

  const apply = () => {
    resolved = true;
    open = false;
    onResolve({ ...choices });
  };
</script>

<Modal bind:open dismissal="dialog" class="max-w-xl">
  <ModalHeader class="pb-0">
    <h2 class="text-lg font-medium">Resolve data conflicts</h2>
  </ModalHeader>
  <ModalBody>
    <div
      class="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
    >
      <p class="text-sm text-muted-foreground">
        {copy.description}
      </p>
      <div class="flex shrink-0 gap-2">
        <Button variant="outline" size="sm" onclick={() => setAll('current')}>
          Keep all current
        </Button>
        <Button variant="outline" size="sm" onclick={() => setAll('fetched')}>
          {copy.useAll}
        </Button>
      </div>
    </div>

    <div class="grid gap-3">
      {#each fields as field (field.key)}
        <fieldset class="rounded-lg border px-3 pb-3 pt-2">
          <legend
            class="px-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground"
          >
            {field.label}
          </legend>
          <div class="grid grid-cols-2 gap-2">
            {#each [{ value: 'current', title: 'Current', display: field.currentDisplay }, { value: 'fetched', title: copy.fetched, display: field.fetchedDisplay }] as option (option.value)}
              {@const selected = choices[field.key] === option.value}
              <button
                type="button"
                aria-pressed={selected}
                onclick={() =>
                  (choices[field.key] = option.value as MergeChoice)}
                class={cn(
                  'flex flex-col rounded-md border px-3 py-2 text-left transition-all',
                  selected
                    ? 'border-primary bg-primary/5 ring-1 ring-primary'
                    : 'border-border hover:border-primary/50',
                )}
              >
                <span
                  class="text-[10px] font-medium uppercase tracking-wide text-muted-foreground"
                >
                  {option.title}
                </span>
                <span class="break-words font-medium">
                  {option.display || '—'}
                </span>
              </button>
            {/each}
          </div>
        </fieldset>
      {/each}
    </div>

    {#if applied.length > 0}
      <div class="mt-4 border-t pt-3">
        <p
          class="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground"
        >
          {copy.applied}
        </p>
        <div class="grid gap-1.5">
          {#each applied as field (field.key)}
            <div class="flex items-baseline justify-between gap-3 text-sm">
              <span class="text-muted-foreground">{field.label}</span>
              <span class="break-words text-right font-medium">
                {field.fetchedDisplay || '—'}
              </span>
            </div>
          {/each}
        </div>
      </div>
    {/if}
  </ModalBody>
  <div class="flex items-center justify-between gap-3 px-6 pb-4">
    <div class="flex flex-col gap-0.5">
      <p class="text-xs text-muted-foreground">
        Any values not listed will be left unchanged.
      </p>
      {#if source === 'lookup'}
        <AeroDataBoxCredit />
      {/if}
    </div>
    <div class="flex gap-2">
      <Button variant="outline" onclick={() => (open = false)}>Cancel</Button>
      <Button onclick={apply}>Apply</Button>
    </div>
  </div>
</Modal>
