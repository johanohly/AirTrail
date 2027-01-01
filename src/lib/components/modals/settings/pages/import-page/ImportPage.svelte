<script lang="ts">
  import { Info } from '@o7/icon/lucide';

  import { PageHeader } from '../';

  import CsvImport from './csv/CsvImport.svelte';
  import { ImportFile, type ImportOptions } from './import-file.svelte';
  import { ImportRun, type ImportJob } from './import-run.svelte';
  import OptionsStep from './OptionsStep.svelte';
  import StartScreen from './start/StartScreen.svelte';
  import StatusStep from './StatusStep.svelte';
  import UserMappingStep from './UserMappingStep.svelte';

  import { page } from '$app/state';
  import { canRestoreAllFlights } from '#lib/authorization/permissions.ts';
  import * as Alert from '#lib/components/ui/alert/index.ts';

  let { open = $bindable() }: { open: boolean } = $props();

  type Step = 'start' | 'options' | 'users' | 'columns' | 'check' | 'status';
  let step = $state<Step>('start');

  let file = $state.raw<ImportFile>();
  let run = $state.raw(new ImportRun());
  let ownerOnly = $state(false);
  let matchAirlineFromFlightNumber = $state(true);
  let dedupeImportedFlights = $state(true);
  let restoreMode = $state(false);

  const canRestore = $derived(canRestoreAllFlights(page.data.authorization));
  const isBackup = $derived(file?.source === 'airtrail');
  const options = $derived<ImportOptions>({
    ownerOnly,
    airlineFromFlightNumber: matchAirlineFromFlightNumber,
    dedupe: dedupeImportedFlights,
    restore: isBackup && restoreMode,
  });

  const choose = async ([chosen]: File[]) => {
    if (!chosen) return;
    const next = new ImportFile(chosen);
    file = next;
    await next.open(options);
    if (file === next && !next.problem)
      step = next.isCsv ? 'columns' : 'options';
  };

  // A file that misses the drop area would otherwise replace the whole page.
  let dragDepth = $state(0);
  const hasFiles = (event: DragEvent) =>
    !!event.dataTransfer?.types.includes('Files');
  const drop = (event: DragEvent) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    dragDepth = 0;
    if (step === 'start') void choose([...event.dataTransfer!.files]);
  };

  const jobFor = (file: ImportFile): ImportJob => ({
    read: (mappings) => file.read(options, mappings),
    dedupe: options.dedupe,
    mode: options.restore ? 'restore' : 'personal',
  });

  const startImport = async () => {
    if (!file) return;
    const current = file;
    const imported = await run.start(jobFor(current), ({ exportedUsers }) => {
      // Pre-v3 AirTrail exports have no user mapping to choose.
      if (!isBackup || !exportedUsers.length) return true;
      current.users = Object.fromEntries(
        exportedUsers.flatMap(({ id, mappedUserId }) =>
          mappedUserId ? [[id, mappedUserId]] : [],
        ),
      );
      step = 'users';
      return false;
    });
    if (imported) step = 'status';
  };

  const importUsers = async (users: Record<string, string>) => {
    if (!file) return;
    file.users = users;
    if (await run.start(jobFor(file))) step = 'status';
  };

  const reset = () => {
    run = new ImportRun();
    file = undefined;
    ownerOnly = false;
    matchAirlineFromFlightNumber = true;
    dedupeImportedFlights = true;
    restoreMode = false;
    step = 'start';
  };
  const closeAndReset = () => {
    reset();
    open = false;
  };
</script>

<svelte:window
  ondragenter={(event) => hasFiles(event) && dragDepth++}
  ondragleave={(event) => hasFiles(event) && dragDepth--}
  ondragover={(event) => hasFiles(event) && event.preventDefault()}
  ondrop={drop}
/>

<PageHeader title="Import" subtitle="Bring your flights into AirTrail">
  {#if step === 'start' || !file}
    <StartScreen
      isReading={!!file?.isReading}
      failed={file?.problem ? file : undefined}
      isOver={dragDepth > 0}
      onfiles={choose}
      onreset={reset}
    />
  {:else if step === 'columns' || step === 'check' || (file.isCsv && step === 'status')}
    <CsvImport
      content={file.content}
      {run}
      {step}
      onstep={(next) => (step = next)}
      onback={reset}
      onclose={closeAndReset}
    />
  {:else if step === 'options'}
    {#if isBackup}
      <Alert.Root variant="info">
        <Info />
        <Alert.Description>
          Custom fields in a backup aren't restored.
          {#if !canRestore}
            Only flights belonging to the exported account you map to yourself
            will be imported. Other passengers will be added as guests.
          {/if}
        </Alert.Description>
      </Alert.Root>
    {/if}
    <OptionsStep
      showAirlineFromFlightNumber={file.settings?.airlineFromFlightNumber}
      showFilterOwner={file.settings?.filterOwner}
      showRestoreMode={isBackup && canRestore}
      bind:ownerOnly
      bind:matchAirlineFromFlightNumber
      bind:dedupeImportedFlights
      bind:restoreMode
      importing={run.busy}
      canImport
      onback={reset}
      onimport={startImport}
    />
  {:else if step === 'users'}
    <UserMappingStep
      exportedUsers={run.exportedUsers}
      userMapping={file.users}
      {restoreMode}
      busy={run.busy}
      onback={() => (step = 'options')}
      onnext={importUsers}
    />
  {:else}
    <StatusStep {run} onclose={closeAndReset} />
  {/if}
</PageHeader>
