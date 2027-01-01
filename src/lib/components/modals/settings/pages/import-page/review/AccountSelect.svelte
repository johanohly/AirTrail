<script lang="ts">
  import type { ImportFile } from '../import-file.svelte';
  import type { ImportSession } from '../import-session.svelte';

  import { page } from '$app/state';
  import * as Select from '#lib/components/ui/select/index.ts';

  let {
    session,
    backup,
    size = 'default',
    class: className,
  }: {
    session: ImportSession;
    backup: ImportFile;
    size?: 'sm' | 'default';
    class?: string;
  } = $props();

  const me = $derived(page.data.user!.id);
  const accounts = $derived(backup.result!.exportedUsers);
  const mine = $derived(
    accounts.find((account) => backup.userOf(account) === me),
  );
</script>

<Select.Root
  type="single"
  value={mine?.id}
  onValueChange={(id) => session.setUsers(backup, { [id]: me })}
>
  <Select.Trigger
    {size}
    class={className}
    aria-label="Your account in {backup.name}"
  >
    <span class="truncate">{mine?.displayName ?? 'Choose'}</span>
  </Select.Trigger>
  <Select.Content>
    {#each accounts as { id, displayName, username } (id)}
      <Select.Item value={id} label="{displayName} (@{username})" />
    {/each}
  </Select.Content>
</Select.Root>
