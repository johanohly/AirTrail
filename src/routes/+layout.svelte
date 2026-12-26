<script lang="ts">
  import '../app.css';
  import { QueryClientProvider } from '@tanstack/svelte-query';
  import { ModeWatcher } from 'mode-watcher';
  import { onMount } from 'svelte';
  import { Toaster } from 'svelte-sonner';
  import { registerSW } from 'virtual:pwa-register';

  import { page } from '$app/state';
  import { hasClientPermission } from '#lib/authorization/permissions.ts';
  import { NavigationDock } from '#lib/components/index.ts';
  import DemoBanner from '#lib/components/demo/DemoBanner.svelte';
  import { TimeDisplayHost } from '#lib/components/display/index.ts';
  import { ConfirmWrapper, ScreenSize } from '#lib/components/helpers/index.ts';
  import {
    AddFlightModal,
    NewVersionAnnouncement,
    SettingsModal,
  } from '#lib/components/modals/index.ts';
  import { Provider as TooltipProvider } from '#lib/components/ui/tooltip/index.ts';
  import {
    canShowStamps,
    dismissStampCard,
    newStamp,
  } from '#lib/components/recap/home/save-confirmation.svelte.ts';
  import { appConfig, openModalsState } from '#lib/state.svelte.ts';
  import { trpc } from '#lib/trpc/index.ts';

  const { data, children } = $props();

  const showStamps = $derived(data.user && canShowStamps(data.user.id));
  $effect(() => {
    if (!showStamps || openModalsState.addFlight) dismissStampCard();
  });

  // Before the page is created: a map that starts without these settings loads a
  // second style as soon as they arrive.
  $effect.pre(() => {
    if (data.appConfig) {
      appConfig.config = data.appConfig.config;
      appConfig.configured = data.appConfig.configured;
      appConfig.envConfigured = data.appConfig.envConfigured;
    }
  });

  // Pages that prefetch return the filled cache in their own data; see
  // `hydratePrefetched`.
  const hydrated = () =>
    (page.data as { trpc?: typeof data.trpc }).trpc ?? data.trpc!;
  const queryClient = data.trpc ? trpc.hydrateFromServer(hydrated) : undefined;

  onMount(() => {
    // Register the service worker so its precache + runtime map caching take
    // effect. SvelteKit doesn't run vite-plugin-pwa's HTML injection, so we
    // register manually here (the app is client-rendered, so onMount runs).
    registerSW({ immediate: true });
  });
</script>

<ModeWatcher />
<ScreenSize />
<Toaster />
<ConfirmWrapper />

{#if hasClientPermission(data.authorization, 'instance.release.check')}
  <NewVersionAnnouncement />
{/if}

{#if queryClient}
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <SettingsModal bind:open={openModalsState.settings} />
      <AddFlightModal bind:open={openModalsState.addFlight} />
      <TimeDisplayHost />
      {#if showStamps}
        <p class="sr-only" role="status">
          {newStamp.notice && newStamp.confirmed && !openModalsState.settings
            ? `${newStamp.notice.title}. ${newStamp.notice.note}.`
            : ''}
        </p>
        {#if newStamp.view}
          <newStamp.view />
        {/if}
      {/if}

      <main class="h-full" data-drawer-wrapper>
        {@render children()}
      </main>

      {#if data.user && !page.error && page.data.chrome !== false}
        <NavigationDock />
        {#if data.demo}
          <DemoBanner demo={data.demo} />
        {/if}
      {/if}
    </TooltipProvider>
  </QueryClientProvider>
{:else}
  <main class="h-full">
    {@render children()}
  </main>
{/if}
