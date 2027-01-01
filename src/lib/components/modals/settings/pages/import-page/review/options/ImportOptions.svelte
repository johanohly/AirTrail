<script lang="ts">
  import type { ImportSession } from '../../import-session.svelte';

  import RestoreAccounts from './RestoreAccounts.svelte';

  import { page } from '$app/state';
  import { canRestoreAllFlights } from '#lib/authorization/permissions.ts';
  import * as Select from '#lib/components/ui/select/index.ts';
  import { Switch } from '#lib/components/ui/switch/index.ts';
  import { pluralize } from '#lib/utils/index.ts';

  let { session }: { session: ImportSession } = $props();

  const me = $derived(page.data.user!.id);
  const { options, backups, ready, counts } = $derived(session);
  const known = $derived(counts.known + counts.completed);
  const others = $derived(
    ready.reduce((sum, { othersCount }) => sum + othersCount, 0),
  );
  const othersNote = $derived.by(() => {
    if (!others) return null;
    const verb = others === 1 ? 'is' : 'are';
    return `${others.toLocaleString()} ${pluralize(others, 'flight')} in the file ${verb} someone else's`;
  });
  const isAlone = $derived(session.files.length === 1);
  const canRestore = $derived(canRestoreAllFlights(page.data.authorization));
</script>

{#snippet option(
  label: string,
  note: string | null,
  checked: boolean,
  onchange: (next: boolean) => void,
  disabled = false,
)}
  <label class="flex items-center justify-between gap-4">
    <span class={['min-w-0', disabled && 'text-muted-foreground']}>
      {label}
      {#if note}
        <span class="block text-xs text-muted-foreground text-pretty">
          {note}
        </span>
      {/if}
    </span>
    <Switch {checked} {disabled} onCheckedChange={onchange} />
  </label>
{/snippet}

<div
  class="space-y-3 text-sm tabular-nums"
  role="group"
  aria-label="Options"
  inert={session.run.isSaving}
>
  {#if !options.restore}
    {#each backups as backup (backup)}
      {@const accounts = backup.result!.exportedUsers}
      {@const mine = accounts.find(({ mappedUserId }) => mappedUserId === me)}
      {#if mine}
        <div class="flex items-center justify-between gap-4">
          <span class="min-w-0 [overflow-wrap:anywhere]">
            Your account in {backups.length > 1 ? backup.name : 'the backup'}
            <span class="block text-xs text-muted-foreground">
              Other people on its flights become guests
            </span>
          </span>
          <Select.Root
            type="single"
            value={mine.id}
            onValueChange={(id) => session.setUsers(backup, { [id]: me })}
          >
            <Select.Trigger
              size="sm"
              class="w-40 min-w-0"
              aria-label="Your account"
            >
              <span class="truncate">{mine.displayName}</span>
            </Select.Trigger>
            <Select.Content>
              {#each accounts as { id, displayName, username } (id)}
                <Select.Item value={id} label="{displayName} (@{username})" />
              {/each}
            </Select.Content>
          </Select.Root>
        </div>
      {/if}
    {/each}
  {/if}
  {#if backups.length && canRestore}
    {@render option(
      'Restore the flights of all users',
      isAlone
        ? 'Compares with every flight on this instance'
        : 'Only for a backup on its own. Remove the other files first',
      options.restore,
      (restore) => session.setOptions({ restore }),
      !isAlone,
    )}
    {#if options.restore}
      <RestoreAccounts {session} backup={backups[0]!} />
    {/if}
  {/if}
  {#if ready.some(({ settings }) => settings?.filterOwner)}
    {@render option(
      'Only import your own flights',
      othersNote,
      options.ownerOnly,
      (ownerOnly) => session.setOptions({ ownerOnly }),
    )}
  {/if}
  {#if ready.some(({ settings }) => settings?.airlineFromFlightNumber)}
    {@render option(
      'Fill in the airline from the flight number',
      null,
      options.airlineFromFlightNumber,
      (airlineFromFlightNumber) =>
        session.setOptions({ airlineFromFlightNumber }),
    )}
  {/if}
  {@render option(
    known
      ? `Skip the ${known.toLocaleString()} ${pluralize(known, 'flight')} you already have`
      : 'Skip flights you already have',
    counts.completed
      ? `${counts.completed.toLocaleString()} of them get details that were missing`
      : null,
    options.dedupe,
    (dedupe) => session.setOptions({ dedupe }),
  )}
  {#if backups.length}
    <p class="text-xs text-muted-foreground">
      Custom fields in a backup aren't restored.
    </p>
  {/if}
</div>
