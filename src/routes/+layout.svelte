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
  import { endMoment, stampState } from '#lib/recap/stamp-moment.svelte.ts';
  import {
    appConfig,
    flightScopeState,
    openModalsState,
  } from '#lib/state.svelte.ts';
  import { trpc } from '#lib/trpc/index.ts';

  const { data, children } = $props();

  $effect(() => {
    if (
      !data.user ||
      page.data.chrome === false ||
      page.route.id === '/share/[slug]' ||
      flightScopeState.current.scope !== 'mine' ||
      openModalsState.addFlight
    )
      endMoment();
  });

  $effect(() => {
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
      {#if data.user && page.data.chrome !== false && page.route.id !== '/share/[slug]'}
        <p class="sr-only" role="status">
          {stampState.moment
            ? `${stampState.moment.title}. ${stampState.moment.note}.`
            : ''}
        </p>
        {#if stampState.view}
          <stampState.view />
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
