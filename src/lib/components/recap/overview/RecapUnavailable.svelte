<script lang="ts">
  import { ArrowLeft } from '@o7/icon/lucide';
  import { online } from 'svelte/reactivity/window';

  import { whose } from '#lib/components/recap/recap-url.ts';
  import { Button } from '#lib/components/ui/button/index.ts';

  import PersonSelect from './PersonSelect.svelte';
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
  <h1 class="mt-6 text-sm">{whose()} year</h1>
  <div class="mt-3 flex items-center gap-4">
    <YearSelect
      {label}
      years={years.includes(label)
        ? years
        : [label, ...years].sort((a, b) => b - a)}
    />
    <PersonSelect {label} />
  </div>
  <p role="status" class="text-muted-foreground mt-3">
    {#if failed}Could not load {whose('your')} flights{:else if loading && !online.current}{whose()}
      flights are unavailable offline.{:else if loading}Loading flights…{:else}No
      completed flights in {label}.{/if}
  </p>
</section>
