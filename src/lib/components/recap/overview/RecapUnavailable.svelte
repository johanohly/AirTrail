<script lang="ts">
  import { ArrowLeft } from '@o7/icon/lucide';
  import { online } from 'svelte/reactivity/window';

  import { Button } from '#lib/components/ui/button/index.ts';

  import YearSelect from './YearSelect.svelte';

  let {
    label,
    years,
    failed,
    loading,
  }: { label: number; years: number[]; failed: boolean; loading: boolean } =
    $props();
</script>

<section class="mx-auto max-w-lg p-6">
  <Button variant="ghost" href="/statistics"><ArrowLeft /> Statistics</Button>
  <h1 class="mt-6 text-sm">Your year</h1>
  <YearSelect
    {label}
    years={years.includes(label) ? years : [label, ...years]}
  />
  <p role="status" class="text-muted-foreground mt-3">
    {#if failed}Could not load your flights{:else if loading && !online.current}Your
      flights are unavailable offline.{:else if loading}Loading flights…{:else}No
      completed flights in {label}.{/if}
  </p>
</section>
