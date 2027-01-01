<script lang="ts">
  import { CircleAlert, LoaderCircle, Plus, X } from '@o7/icon/lucide';

  import { FILE_TYPES, type ImportFile } from '../import-file.svelte';
  import type { ImportSession } from '../import-session.svelte';
  import SourceIcon from '../SourceIcon.svelte';

  import { Button } from '#lib/components/ui/button/index.ts';
  import { Card } from '#lib/components/ui/card/index.ts';
  import * as Select from '#lib/components/ui/select/index.ts';
  import { yearsOf } from '#lib/import/review/open-questions.ts';
  import {
    fromSource,
    sourceOf,
    SOURCES,
    type SourceValue,
  } from '#lib/import/sources/sources.ts';
  import { pluralize } from '#lib/utils/index.ts';

  let { session }: { session: ImportSession } = $props();

  /** TripIt has a file for every trip, so files of one app share a row. */
  const rows = $derived.by(() => {
    const byApp = new Map<unknown, ImportFile[]>();
    for (const file of session.files) {
      const isOnItsOwn =
        !file.source || !!file.problem || sourceOf(file.source).kind !== 'app';
      const key = isOnItsOwn ? file : file.source;
      byApp.set(key, [...(byApp.get(key) ?? []), file]);
    }
    return [...byApp.values()];
  });

  const summaryOf = (files: ImportFile[]) => {
    const [first] = files as [ImportFile];
    if (files.some(({ isReading }) => isReading)) return 'Reading the file';
    if (first.problem) return "Can't be read as";
    if (!first.result)
      return `${first.rowCount.toLocaleString()} ${pluralize(first.rowCount, 'row')} from`;
    const flights = files.reduce(
      (sum, { result }) => sum + (result?.flights.length ?? 0),
      0,
    );
    const accounts = first.result.exportedUsers.length;
    return !flights && accounts
      ? `${accounts} ${pluralize(accounts, 'account')} in`
      : `${flights.toLocaleString()} ${pluralize(flights, 'flight')} from`;
  };
  const describe = (files: ImportFile[]) => {
    const [first] = files as [ImportFile];
    const name = files.length > 1 ? `${files.length} files` : first.name;
    if (first.problem) return first.source ? `${name}: ${first.problem}` : name;
    const years = yearsOf(files.flatMap(({ result }) => result?.flights ?? []));
    return years ? `${years}, ${name}` : name;
  };
</script>

<Card class="divide-y">
  {#each rows as files (files[0])}
    {@const first = files[0]!}
    <div
      class="grid grid-cols-[2.25rem_minmax(0,1fr)_auto_auto] items-center gap-x-3 gap-y-2 p-3"
      role="group"
      aria-label={describe(files)}
    >
      <span class="flex size-9 items-center justify-center">
        {#if first.isReading}
          <LoaderCircle
            size={18}
            class="animate-spin text-muted-foreground motion-reduce:animate-none"
          />
        {:else if first.problem || !first.source}
          <CircleAlert size={18} class="text-destructive" />
        {:else}
          <SourceIcon source={first.source} />
        {/if}
      </span>
      <div class="min-w-0 max-sm:col-span-2">
        <div
          class="flex flex-wrap items-center gap-x-1.5 text-sm font-medium tabular-nums"
        >
          <span
            class={[
              'text-pretty',
              first.problem && !first.isReading && 'text-destructive',
            ]}
            role={first.problem ? 'alert' : undefined}
          >
            {first.source
              ? summaryOf(files)
              : (first.problem ?? 'Reading the file')}
          </span>
          {#if first.source && !first.isReading}
            <Select.Root
              type="single"
              value={first.source}
              onValueChange={(source) =>
                session.correct(files, source as SourceValue)}
            >
              <Select.Trigger
                size="sm"
                class="-my-1 -ml-1 h-7! w-auto gap-1 border-transparent bg-transparent px-1 font-medium shadow-none hover:bg-accent dark:bg-transparent"
                aria-label="Where {first.name} is from"
                disabled={session.run.isSaving}
              >
                {fromSource(first.source)}
              </Select.Trigger>
              <Select.Content>
                {#each SOURCES as { value, name } (value)}
                  <Select.Item {value} label={name} />
                {/each}
              </Select.Content>
            </Select.Root>
          {/if}
        </div>
        <p
          class={[
            'text-xs tabular-nums text-muted-foreground',
            first.problem ? '[overflow-wrap:anywhere]' : 'truncate',
          ]}
        >
          {describe(files)}
        </p>
      </div>
      {#if first.isCsv && !first.isReading}
        <Button
          variant={first.columns ? 'ghost' : 'outline'}
          size="sm"
          class="max-sm:col-start-2 max-sm:row-start-2 max-sm:justify-self-start"
          disabled={session.run.isSaving}
          onclick={() => session.match(first)}
        >
          {first.columns ? 'Columns' : 'Choose columns'}
        </Button>
      {/if}
      <Button
        variant="ghost"
        size="icon-sm"
        class="col-start-4 text-muted-foreground"
        aria-label="Remove {describe(files)}"
        disabled={session.run.isSaving}
        onclick={() => session.remove(files)}
      >
        <X size={16} />
      </Button>
    </div>
  {/each}
  {#if !session.run.isSaving}
    <label
      class="flex h-10 cursor-pointer items-center gap-3 rounded-b-xl px-3 text-sm text-muted-foreground transition-colors hover:bg-card-hover hover:text-foreground has-focus-visible:ring-2 has-focus-visible:ring-ring"
    >
      <span class="flex w-9 justify-center"><Plus size={16} /></span>
      Add another file
      <!-- Emptied first, or choosing the same file again would do nothing. -->
      <input
        type="file"
        multiple
        class="sr-only"
        accept={FILE_TYPES}
        onclick={(event) => (event.currentTarget.value = '')}
        onchange={(event) =>
          session.take([...(event.currentTarget.files ?? [])])}
      />
    </label>
  {/if}
</Card>
