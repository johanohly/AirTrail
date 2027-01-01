<script lang="ts">
  import { onMount } from 'svelte';
  import { prefersReducedMotion } from 'svelte/motion';

  import type { ImportSession } from '../import-session.svelte';

  import DuplicatesHint from './DuplicatesHint.svelte';
  import FileList from './FileList.svelte';
  import FlightList from './flights/FlightList.svelte';
  import ImportBar from './ImportBar.svelte';
  import ImportResult from './ImportResult.svelte';
  import ImportMap from './map/ImportMap.svelte';
  import MapLegend from './map/MapLegend.svelte';
  import ImportOptions from './options/ImportOptions.svelte';
  import Questions from './questions/Questions.svelte';

  import { supportsMapWebGL } from '#lib/map/runtime.ts';

  let { session, onreset }: { session: ImportSession; onreset: () => void } =
    $props();

  const { counts, run, isDone } = $derived(session);
  const hasFlights = $derived(session.merged.flights.length > 0);
  const isNothingNew = $derived(
    counts.known + counts.completed > 0 &&
      !counts.new &&
      !counts.blocked &&
      !counts.unchecked &&
      !run.isSaving,
  );

  const hasMap = supportsMapWebGL();

  let year = $state<number | null>(null);
  let top = $state<HTMLElement>();
  onMount(() => {
    top?.focus({ preventScroll: true });
    top?.scrollIntoView({ block: 'start' });
  });

  const behavior = () => (prefersReducedMotion.current ? 'auto' : 'smooth');
  let questions = $state<HTMLElement | null>(null);
  const showQuestions = () => {
    questions?.scrollIntoView({ block: 'center', behavior: behavior() });
    questions?.focus({ preventScroll: true });
  };

  const startImport = () => {
    year = null;
    // The map shows how far it is.
    top?.scrollIntoView({ block: 'start', behavior: behavior() });
    void session.import();
  };
</script>

<div
  bind:this={top}
  tabindex="-1"
  role="group"
  aria-label="Check your flights"
  class="scroll-mt-4 space-y-4 outline-none"
>
  {#if !isDone}
    <FileList {session} />
  {/if}
  {#if isDone || isNothingNew}
    {#key isDone}
      <ImportResult {session} />
    {/key}
  {/if}
  {#if hasFlights}
    <div class="space-y-2.5">
      {#if hasMap}
        <ImportMap {session} {year} />
      {/if}
      <MapLegend {session} />
    </div>
  {/if}
  <Questions {session} bind:card={questions} />
  {#if hasFlights}
    <FlightList {session} bind:year />
  {/if}
  {#if session.ready.length && !isDone}
    <ImportOptions {session} />
  {/if}
  {#if isDone && session.duplicates}
    <DuplicatesHint count={session.duplicates} />
  {/if}
  {#if session.files.some(({ problem }) => !problem)}
    <ImportBar
      {session}
      onimport={startImport}
      {onreset}
      onshowquestions={showQuestions}
    />
  {/if}
</div>
