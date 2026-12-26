<script lang="ts">
  import { LoaderCircle } from '@o7/icon/lucide';

  import {
    recapPeople,
    recapPerson,
    recapQuery,
    recapScope,
    recapUrl,
  } from '#lib/components/recap/recap-url.ts';
  import * as Select from '#lib/components/ui/select/index.ts';
  import {
    completedLog,
    yearOrLatest,
    yearsIn,
  } from '#lib/recap/recap-year.ts';
  import { trpc } from '#lib/trpc/index.ts';
  import { prepareFlightData } from '#lib/utils/index.ts';
  import { goto } from '$app/navigation';

  let { label }: { label: number } = $props();

  const people = $derived(
    recapPeople().toSorted((a, b) =>
      a.displayName.localeCompare(b.displayName),
    ),
  );
  const person = $derived(recapPerson());
  let opening = $state<string | null>(null);
  // Going anywhere else gives up on the person still being opened.
  $effect(() => {
    void recapUrl().href;
    return () => {
      opening = null;
    };
  });

  // The year on screen stays until the other person's flights are here.
  const open = async (id: string) => {
    const chosen = people.find((user) => user.id === id);
    if (!chosen) return;
    const scope = recapScope(chosen);
    opening = id;
    // Offline, a request would wait for the connection to come back.
    if (navigator.onLine) await trpc.flight.list.utils.prefetch(scope);
    if (opening !== id) return;
    opening = null;
    const flights = trpc.flight.list.utils.getData(scope) ?? [];
    const years = yearsIn(
      completedLog(prepareFlightData(flights), id, new Date()),
    );
    await goto(recapQuery(yearOrLatest(years, label), {}, chosen), {
      shallow: true,
    });
  };
</script>

{#if people.length > 1 && person}
  <Select.Root type="single" bind:value={() => person.id, open}>
    <Select.Trigger
      size="sm"
      class="w-auto max-w-44 min-w-0"
      aria-label="Person, {person.displayName}"
      aria-busy={!!opening}
    >
      <span class="truncate">{person.displayName}</span>
      {#if opening}<LoaderCircle class="animate-spin" />{/if}
    </Select.Trigger>
    <Select.Content collisionPadding={16} class="max-w-[calc(100vw-2rem)]">
      {#each people as { id, displayName } (id)}
        <Select.Item value={id} label={displayName}>
          <div class="truncate">{displayName}</div>
        </Select.Item>
      {/each}
    </Select.Content>
  </Select.Root>
{/if}
