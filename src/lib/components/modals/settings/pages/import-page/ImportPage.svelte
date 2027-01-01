<script lang="ts">
  import { Info } from '@o7/icon/lucide';
  import { toast } from 'svelte-sonner';

  import { PageHeader } from '../';

  import CsvImport from './csv/CsvImport.svelte';
  import FileStep from './FileStep.svelte';
  import { ImportRun, type ImportJob } from './import-run.svelte';
  import OptionsStep from './OptionsStep.svelte';
  import PlatformTabs from './PlatformTabs.svelte';
  import StatusStep from './StatusStep.svelte';
  import UserMappingStep from './UserMappingStep.svelte';

  import { page } from '$app/state';
  import { canRestoreAllFlights } from '#lib/authorization/permissions.ts';
  import * as Alert from '#lib/components/ui/alert/index.ts';
  import { Button } from '#lib/components/ui/button/index.ts';
  import { Card } from '#lib/components/ui/card/index.ts';
  import { processFile, type AppPlatform } from '#lib/import/index.ts';
  import { platforms, type Platform } from '#lib/import/platforms.ts';
  import { cn } from '#lib/utils/index.ts';

  let { open = $bindable() }: { open: boolean } = $props();

  const STEP_LABELS = {
    source: 'Source',
    file: 'File',
    options: 'Options',
    users: 'Users',
    columns: 'Columns',
    check: 'Check',
    status: 'Status',
  };
  type Step = keyof typeof STEP_LABELS;

  let step = $state<Step>('source');

  let files: FileList | null = $state(null);
  let fileError: string | null = $state(null);
  let run = $state.raw(new ImportRun());

  let platform = $state<Platform>(platforms[0]);
  let userMapping = $state<Record<string, string>>({});
  let ownerOnly = $state(false);
  let matchAirlineFromFlightNumber = $state(true);
  let dedupeImportedFlights = $state(true);
  let restoreMode = $state(false);

  const importMode = $derived<'personal' | 'restore'>(
    platform.value === 'airtrail' && restoreMode ? 'restore' : 'personal',
  );
  const canRestore = $derived(canRestoreAllFlights(page.data.authorization));
  const isCsv = $derived(platform.value === 'csv');

  const steps = $derived.by((): Step[] => {
    if (isCsv) return ['source', 'file', 'columns', 'check', 'status'];
    return platform.value === 'airtrail'
      ? ['source', 'file', 'options', 'users', 'status']
      : ['source', 'file', 'options', 'status'];
  });

  const validateFile = () => {
    const file = files?.[0];
    if (!file) return;

    if (isCsv) {
      fileError = /\.(?:csv|txt|tsv)$/i.test(file.name)
        ? null
        : 'Save the file as CSV first';
    } else if (
      !file.name.endsWith('.csv') &&
      !file.name.endsWith('.txt') &&
      !file.name.endsWith('.json') &&
      !file.name.endsWith('.ics')
    ) {
      fileError = 'File type not supported';
    } else {
      fileError = null;
    }
  };

  const canImport = $derived(!!files?.[0] && !fileError);

  const jobFor = (
    file: File,
    source: AppPlatform,
    mapping?: Record<string, string>,
  ): ImportJob => {
    const options = {
      filterOwner: ownerOnly,
      airlineFromFlightNumber: matchAirlineFromFlightNumber,
      importMode,
      userMapping: mapping,
    };
    return {
      read: (mappings) =>
        processFile(file, source, {
          ...options,
          airportMapping: mappings?.airports,
          airlineMapping: mappings?.airlines,
          aircraftMapping: mappings?.aircraft,
        }),
      dedupe: dedupeImportedFlights,
      mode: importMode,
    };
  };

  let originalFile: File | null = null;

  const handleImport = async () => {
    const file = files?.[0];
    const { value } = platform;
    if (!file || fileError || value === 'csv') return;
    originalFile = file;

    const imported = await run.start(jobFor(file, value), (result) => {
      // Pre-v3 AirTrail exports have no user mapping to choose.
      if (value === 'airtrail' && result.exportedUsers.length > 0) {
        userMapping = Object.fromEntries(
          result.exportedUsers
            .filter((user) => user.mappedUserId)
            .map((user) => [user.id, user.mappedUserId!]),
        );
        step = 'users';
        return false;
      }
      if (!result.flights.length) {
        toast.error('No flights found in the file');
        files = null;
        return false;
      }
      return true;
    });
    if (!imported) return;
    files = null;
    step = 'status';
  };

  const handleUserMappingNext = async (mapping: Record<string, string>) => {
    userMapping = mapping;
    if (!originalFile) return;
    if (await run.start(jobFor(originalFile, 'airtrail', mapping)))
      step = 'status';
  };

  const closeAndReset = () => {
    run = new ImportRun();
    userMapping = {};
    files = null;
    originalFile = null;
    fileError = null;
    ownerOnly = false;
    matchAirlineFromFlightNumber = true;
    dedupeImportedFlights = true;
    restoreMode = false;
    platform = platforms[0];
    step = 'source';
    open = false;
  };
</script>

<PageHeader title="Import">
  {#snippet subtitleHtml()}
    <p class="text-muted-foreground text-sm">
      Import your data from another platform. Learn more about the platforms <a
        href="https://airtrail.johan.ohly.dk/docs/features/import"
        target="_blank"
        class="text-blue-500 underline"
      >
        in the documentation
      </a>.
    </p>
  {/snippet}

  <nav class="-mt-2 mb-2" aria-label="Import steps">
    <ol class="flex items-center gap-2 text-sm">
      {#each steps as s, i (s)}
        <li
          class={cn('flex items-center gap-2', {
            'text-primary': step === s,
          })}
        >
          <div
            class={cn(
              'h-6 w-6 rounded-full border flex items-center justify-center text-[0.8rem]',
              {
                'bg-primary text-primary-foreground border-primary': step === s,
                'text-muted-foreground border-muted': step !== s,
              },
            )}
            aria-current={step === s ? 'step' : undefined}
          >
            {i + 1}
          </div>
          <span class="hidden sm:inline text-muted-foreground">
            {STEP_LABELS[s]}
          </span>
          {#if i < steps.length - 1}
            <span class="text-muted-foreground">/</span>
          {/if}
        </li>
      {/each}
    </ol>
  </nav>

  {#if step === 'source'}
    <!-- Step 1: Choose source/platform -->
    <div class="space-y-2">
      <h3 class="text-sm font-medium">Choose a source</h3>
      <Card class="p-3">
        <PlatformTabs bind:platform />
      </Card>
    </div>
    <div class="mt-4 flex justify-end">
      <Button onclick={() => (step = 'file')}>Next</Button>
    </div>
  {:else if step === 'file'}
    <!-- Not shown while choosing a source: it would resize the window under a
         press on Next, and the click would miss. -->
    {#if platform.value === 'airtrail'}
      <Alert.Root variant="info" class="mb-4">
        <Info />
        <Alert.Description>
          Custom field values are included in the export for reference, but are
          not restored during import.
          {#if !canRestore}
            Only flights belonging to the exported account you map to yourself
            will be imported. Other passengers will be added as guests.
          {/if}
        </Alert.Description>
      </Alert.Root>
    {:else if platform.value === 'milesandmore'}
      <Alert.Root variant="info" class="mb-4">
        <Info />
        <Alert.Description>
          Download your trip history from lufthansa.com with a short snippet in
          your browser's console. The steps are <a
            href="https://airtrail.johan.ohly.dk/docs/features/import#miles--more"
            target="_blank"
            class="text-blue-500 underline"
          >
            in the documentation
          </a>. Files saved from the older Miles & More segment list also work.
        </Alert.Description>
      </Alert.Root>
    {/if}
    <FileStep
      bind:files
      {fileError}
      {validateFile}
      {isCsv}
      canNext={canImport}
      onback={() => (step = 'source')}
      onnext={() => (step = isCsv ? 'columns' : 'options')}
    />
  {:else if isCsv && files?.[0]}
    <CsvImport
      file={files[0]}
      {run}
      step={step === 'check' || step === 'status' ? step : 'columns'}
      onstep={(next) => (step = next)}
      onback={() => (step = 'file')}
      onclose={closeAndReset}
    />
  {:else if step === 'options'}
    <OptionsStep
      showAirlineFromFlightNumber={platform.options.airlineFromFlightNumber}
      showFilterOwner={platform.options.filterOwner}
      showRestoreMode={platform.value === 'airtrail' && canRestore}
      bind:ownerOnly
      bind:matchAirlineFromFlightNumber
      bind:dedupeImportedFlights
      bind:restoreMode
      importing={run.busy}
      {canImport}
      onback={() => (step = 'file')}
      onimport={handleImport}
    />
  {:else if step === 'users'}
    <UserMappingStep
      exportedUsers={run.exportedUsers}
      {userMapping}
      {restoreMode}
      busy={run.busy}
      onback={() => (step = 'options')}
      onnext={handleUserMappingNext}
    />
  {:else}
    <StatusStep {run} onclose={closeAndReset} />
  {/if}
</PageHeader>
