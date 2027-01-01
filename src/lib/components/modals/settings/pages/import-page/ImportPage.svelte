<script lang="ts">
  import { onDestroy } from 'svelte';

  import { PageHeader } from '../';

  import CsvColumns from './csv/CsvColumns.svelte';
  import { ImportSession } from './import-session.svelte';
  import ReviewScreen from './review/ReviewScreen.svelte';
  import { keepRunningImport, takeRunningImport } from './running-import';
  import StartScreen from './start/StartScreen.svelte';

  import { cn } from '#lib/utils/index.ts';

  let session = $state.raw(takeRunningImport() ?? new ImportSession());
  onDestroy(() => keepRunningImport(session));
  const reset = () => (session = new ImportSession());

  const canDrop = $derived(
    session.stage !== 'columns' && !session.run.isSaving && !session.isDone,
  );
  // A file that misses the drop area would otherwise replace the whole page.
  let dragDepth = $state(0);
  const hasFiles = (event: DragEvent) =>
    !!event.dataTransfer?.types.includes('Files');
  const drop = (event: DragEvent) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    dragDepth = 0;
    if (canDrop) void session.take([...event.dataTransfer!.files]);
  };
</script>

<svelte:window
  ondragenter={(event) => hasFiles(event) && dragDepth++}
  ondragleave={(event) => hasFiles(event) && dragDepth--}
  ondragover={(event) => hasFiles(event) && event.preventDefault()}
  ondrop={drop}
/>

<PageHeader title="Import" subtitle="Bring your flights into AirTrail">
  {#if session.stage === 'columns' && session.matching}
    {#key session.matching}
      <CsvColumns
        file={session.matching}
        onback={session.leaveColumns}
        ondone={session.useColumns}
      />
    {/key}
  {:else if session.stage === 'review'}
    <div
      class={cn(
        dragDepth > 0 &&
          canDrop &&
          'rounded-xl ring-2 ring-primary ring-offset-8 ring-offset-background',
      )}
    >
      <ReviewScreen {session} onreset={reset} />
    </div>
  {:else}
    <StartScreen
      isReading={session.files.some(({ isReading }) => isReading)}
      failed={session.files.find(({ problem }) => problem)}
      isOver={dragDepth > 0}
      onfiles={session.take}
      onreset={reset}
    />
  {/if}
</PageHeader>
