<script lang="ts">
  import { CircleAlert, CircleCheck } from '@o7/icon/lucide';
  import { onMount } from 'svelte';

  import type { ImportSession } from '../import-session.svelte';

  import {
    newStamp,
    openStamp,
    stampLink,
  } from '#lib/components/recap/home/save-confirmation.svelte.ts';
  import { pluralize } from '#lib/utils/index.ts';

  let { session }: { session: ImportSession } = $props();

  const { counts, isDone } = $derived(session);
  const known = $derived(counts.known + counts.completed);
  const flights = (count: number) =>
    `${count.toLocaleString()} ${pluralize(count, 'flight')}`;

  const title = $derived.by(() => {
    if (!isDone) return 'Nothing new here';
    if (counts.added) return `${flights(counts.added)} added to AirTrail`;
    if (counts.updated) return `${flights(counts.updated)} completed`;
    return 'No flights were added';
  });
  const text = $derived.by(() => {
    if (!isDone) {
      const all =
        known === 1 ? 'this flight' : `all ${known.toLocaleString()} flights`;
      return counts.completed
        ? `You have ${all}. ${counts.completed.toLocaleString()} can get details that are missing.`
        : `You already have ${all}.`;
    }
    return [
      counts.added &&
        counts.updated &&
        `${counts.updated.toLocaleString()} you already had got missing details`,
      known &&
        `${known.toLocaleString()} you already had ${known === 1 ? 'was' : 'were'} skipped`,
    ]
      .filter(Boolean)
      .join(', ');
  });
  const isGood = $derived(!isDone || counts.added + counts.updated + known > 0);

  let heading = $state<HTMLElement>();
  onMount(() => {
    if (isDone) heading?.focus({ preventScroll: true });
  });
</script>

<!-- Settings traps focus, so the stamp link must also be reachable here. -->
{#if isDone}
  <div role="status" class="sr-only focus-within:not-sr-only">
    {#if newStamp.notice}
      <a
        href={stampLink(newStamp.notice)}
        onclick={openStamp}
        onfocus={() => (newStamp.importFocused = true)}
        onblur={() => (newStamp.importFocused = false)}
      >
        {newStamp.notice.title}. {newStamp.notice.note}
      </a>
    {/if}
  </div>
{/if}
<div class="flex items-start gap-3">
  {#if isGood}
    <CircleCheck
      size={20}
      class="mt-0.5 shrink-0 text-green-600 dark:text-green-500"
    />
  {:else}
    <CircleAlert
      size={20}
      class="mt-0.5 shrink-0 text-amber-600 dark:text-amber-500"
    />
  {/if}
  <div>
    <h3
      bind:this={heading}
      tabindex="-1"
      class="font-medium tabular-nums outline-none"
      role="status"
    >
      {title}
    </h3>
    {#if text}
      <p class="text-sm tabular-nums text-muted-foreground text-pretty">
        {text}
      </p>
    {/if}
  </div>
</div>
