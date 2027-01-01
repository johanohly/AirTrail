<script lang="ts">
  import { toast } from 'svelte-sonner';

  import type { ImportFile } from '../../import-file.svelte';
  import type { ImportSession } from '../../import-session.svelte';

  import * as Select from '#lib/components/ui/select/index.ts';
  import { api } from '#lib/trpc/index.ts';

  /** Who the accounts of a backup are here, when all of them are restored. */
  let { session, backup }: { session: ImportSession; backup: ImportFile } =
    $props();

  const accounts = $derived(backup.result!.exportedUsers);

  let users = $state.raw<
    { id: string; username: string; displayName: string }[]
  >([]);
  api.user.list.query().then(
    (all) => (users = all),
    () => toast.error('Failed to load the users'),
  );

  const choose = (account: string, user: string) =>
    session.setUsers(
      backup,
      Object.fromEntries(
        accounts.flatMap(({ id, mappedUserId }) => {
          const chosen = id === account ? user : mappedUserId;
          return chosen ? [[id, chosen]] : [];
        }),
      ),
    );
</script>

<ul class="space-y-2 border-l pl-4">
  {#each accounts as { id, username, displayName, mappedUserId } (id)}
    <li class="flex items-center justify-between gap-4">
      <span class="min-w-0 truncate" title="@{username}">{displayName}</span>
      <Select.Root
        type="single"
        value={mappedUserId ?? ''}
        onValueChange={(user) => choose(id, user)}
      >
        <Select.Trigger
          size="sm"
          class="w-40 min-w-0"
          aria-label="Who {displayName} is here"
        >
          <span class="truncate">
            {users.find((user) => user.id === mappedUserId)?.displayName ??
              (mappedUserId ? '' : 'Guest')}
          </span>
        </Select.Trigger>
        <Select.Content>
          <Select.Item value="" label="Guest" />
          {#each users as user (user.id)}
            <Select.Item
              value={user.id}
              label="{user.displayName} (@{user.username})"
            />
          {/each}
        </Select.Content>
      </Select.Root>
    </li>
  {/each}
</ul>
