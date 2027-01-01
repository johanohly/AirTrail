<script lang="ts">
  import { CircleAlert } from '@o7/icon/lucide';

  import type { ImportFile } from '../../import-file.svelte';
  import type { ImportSession } from '../../import-session.svelte';

  import { page } from '$app/state';
  import * as Select from '#lib/components/ui/select/index.ts';

  let { session, backup }: { session: ImportSession; backup: ImportFile } =
    $props();

  const where = $derived(
    session.backups.length > 1 ? backup.name : 'the backup',
  );
</script>

<div
  class="grid items-center gap-x-4 gap-y-2 p-4 sm:grid-cols-[minmax(0,1fr)_17rem]"
>
  <div class="flex items-start gap-3">
    <CircleAlert
      size={18}
      class="mt-0.5 shrink-0 text-amber-600 dark:text-amber-500"
    />
    <div class="min-w-0">
      <p class="text-sm font-medium [overflow-wrap:anywhere]">
        Which account in {where} is yours?
      </p>
      <p class="text-xs text-muted-foreground text-pretty">
        Only its flights are imported
      </p>
    </div>
  </div>
  <Select.Root
    type="single"
    onValueChange={(id) =>
      session.setUsers(backup, { [id]: page.data.user!.id })}
  >
    <Select.Trigger aria-label="Your account in {where}">Choose</Select.Trigger>
    <Select.Content>
      {#each backup.result!.exportedUsers as user (user.id)}
        <Select.Item
          value={user.id}
          label="{user.displayName} (@{user.username})"
        />
      {/each}
    </Select.Content>
  </Select.Root>
</div>
