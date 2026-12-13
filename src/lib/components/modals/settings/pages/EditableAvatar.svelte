<script lang="ts">
  import { Camera, Loader, Trash2, Upload } from '@o7/icon/lucide';
  import { toast } from 'svelte-sonner';

  import { refreshAll } from '$app/navigation';
  import { UserAvatar } from '#lib/components/display/index.ts';
  import * as DropdownMenu from '#lib/components/ui/dropdown-menu/index.ts';

  const ACCEPT = 'image/png,image/jpeg,image/webp,image/gif,image/avif';

  let {
    user,
    canUpload = true,
    canRemove = canUpload,
    lockedTitle,
    size = 40,
  }: {
    user: { id: string; username: string; avatarHash: string | null };
    canUpload?: boolean;
    canRemove?: boolean;
    /** Tooltip on the avatar when no picture can be uploaded. */
    lockedTitle?: string;
    size?: number;
  } = $props();

  let input = $state<HTMLInputElement | null>(null);
  let busy = $state(false);

  const send = async (init: RequestInit, success: string, failure: string) => {
    busy = true;
    try {
      const response = await fetch(
        `/api/users/${encodeURIComponent(user.id)}/avatar`,
        init,
      );
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        toast.error(typeof body?.error === 'string' ? body.error : failure);
        return;
      }
      await refreshAll();
      toast.success(success);
    } catch {
      toast.error(failure);
    } finally {
      busy = false;
    }
  };

  const upload = (event: Event) => {
    const target = event.target as HTMLInputElement;
    const file = target.files?.[0];
    target.value = '';
    if (!file) return;
    const body = new FormData();
    body.append('file', file);
    void send(
      { method: 'POST', body },
      'Picture updated',
      'Failed to upload picture',
    );
  };

  const remove = () =>
    send({ method: 'DELETE' }, 'Picture removed', 'Failed to remove picture');
</script>

{#if canUpload || (canRemove && user.avatarHash)}
  <DropdownMenu.Root>
    <DropdownMenu.Trigger disabled={busy}>
      {#snippet child({ props })}
        <button
          {...props}
          type="button"
          class="relative block shrink-0 rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-wait"
          aria-label="Edit profile picture"
          title="Edit profile picture"
        >
          <UserAvatar
            username={user.username}
            userId={user.id}
            avatarHash={user.avatarHash}
            {size}
            class={busy ? 'brightness-50' : ''}
          />
          <span
            class="absolute -bottom-0.5 -right-0.5 flex size-[18px] items-center justify-center rounded-full border bg-background text-muted-foreground shadow-xs"
            aria-hidden="true"
          >
            {#if busy}
              <Loader size={10} class="animate-spin" />
            {:else}
              <Camera size={10} />
            {/if}
          </span>
        </button>
      {/snippet}
    </DropdownMenu.Trigger>
    <DropdownMenu.Content align="start">
      {#if canUpload}
        <DropdownMenu.Item onSelect={() => input?.click()}>
          <Upload size={16} />
          {user.avatarHash ? 'Change picture' : 'Upload picture'}
        </DropdownMenu.Item>
      {/if}
      {#if canRemove && user.avatarHash}
        <DropdownMenu.Item variant="destructive" onSelect={remove}>
          <Trash2 size={16} />
          Remove picture
        </DropdownMenu.Item>
      {/if}
    </DropdownMenu.Content>
  </DropdownMenu.Root>
  <input
    bind:this={input}
    type="file"
    accept={ACCEPT}
    class="hidden"
    onchange={upload}
  />
{:else}
  <UserAvatar
    username={user.username}
    userId={user.id}
    avatarHash={user.avatarHash}
    {size}
    title={lockedTitle}
  />
{/if}
