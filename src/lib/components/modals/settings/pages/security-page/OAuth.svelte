<script lang="ts">
  import { LoaderCircle } from '@o7/icon/lucide';
  import { toast } from 'svelte-sonner';

  import { refreshAll } from '$app/navigation';
  import { Confirm } from '#lib/components/helpers/index.ts';
  import { Button } from '#lib/components/ui/button/index.ts';
  import type { PageUser } from '#lib/db/types.ts';
  import { appConfig } from '#lib/state.svelte.ts';
  import { api } from '#lib/trpc/index.ts';
  import { getErrorText } from '#lib/utils/error.ts';

  let { user }: { user: PageUser | null } = $props();

  let loading = $state(false);
  const link = async () => {
    loading = true;
    const redirect = window.location.origin + '/login';
    if (!redirect) return;

    try {
      const resp = await api.oauth.authorize.mutate({ redirect, link: true });
      window.location.href = resp.url;
    } catch (err) {
      toast.error(getErrorText(err));
    } finally {
      loading = false;
    }
  };

  const unlink = async () => {
    loading = true;
    try {
      await api.oauth.unlink.mutate();
      await refreshAll();
      toast.info('OAuth unlinked successfully.');
    } catch (err) {
      toast.error(getErrorText(err));
    } finally {
      loading = false;
    }
  };
</script>

{#if user && appConfig?.config?.oauth?.enabled}
  <div class="flex items-center justify-between p-4 rounded-lg border">
    <div class="space-y-0.5">
      <h4 class="font-medium leading-4">OAuth</h4>
      <p class="text-sm text-muted-foreground">
        {#if user.hasOAuthLinked}
          {#if user.hasPassword}
            You can currently sign in via OAuth.
          {:else}
            Set a password before unlinking, or you won't be able to sign in.
          {/if}
        {:else}
          Link your account to an OAuth provider.
        {/if}
      </p>
    </div>
    <div>
      {#if user.hasOAuthLinked}
        <Confirm
          onConfirm={unlink}
          title="Unlink OAuth"
          description="Are you sure you want to unlink your OAuth account?"
          confirmText="Unlink"
        >
          {#snippet triggerContent({ props })}
            <Button
              variant="outline"
              {...props}
              disabled={loading || !user.hasPassword}
            >
              {#if loading}
                <LoaderCircle class="animate-spin mr-1" size={16} />
              {/if}
              Unlink
            </Button>
          {/snippet}
        </Confirm>
      {:else}
        <Button onclick={link} disabled={loading} variant="outline">
          {#if loading}
            <LoaderCircle class="animate-spin mr-1" size={16} />
          {/if}
          Link
        </Button>
      {/if}
    </div>
  </div>
{/if}
