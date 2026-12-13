<script lang="ts">
  import EditableAvatar from '../EditableAvatar.svelte';
  import { PageHeader } from '../index';

  import EditUserForm from './EditUserForm.svelte';

  import { page } from '$app/state';
  import { Button } from '#lib/components/ui/form/index.ts';

  const user = $derived(page.data.user);
</script>

<PageHeader
  title="General"
  subtitle="Set up your account and manage your settings."
>
  {#if user}
    <div class="flex items-center justify-between gap-4">
      <div class="flex min-w-0 items-center gap-3">
        <EditableAvatar
          {user}
          canUpload={!user.avatarLocked && !page.data.demo}
          lockedTitle={user.avatarLocked
            ? 'Picture managed by your identity provider'
            : undefined}
        />
        <div class="min-w-0">
          <h4 class="truncate font-medium leading-4">{user.displayName}</h4>
          <span class="text-sm text-muted-foreground">
            {user.isOwner ? 'Owner' : (user.roleName ?? 'No role')}
          </span>
        </div>
      </div>
      <form method="POST" action="/log-out">
        <Button variant="destructiveOutline">Log out</Button>
      </form>
    </div>
    <EditUserForm />
  {/if}
</PageHeader>
