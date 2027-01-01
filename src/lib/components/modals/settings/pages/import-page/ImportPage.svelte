<script lang="ts">
  import { Info } from '@o7/icon/lucide';
  import { toast } from 'svelte-sonner';

  import { PageHeader } from '../';

  import CsvImport, { type CsvStep } from './csv/CsvImport.svelte';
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
  import { processFile } from '#lib/import/index.ts';
  import { platforms, type Platform } from '#lib/import/platforms.ts';
  import { cn } from '#lib/utils/index.ts';

  let { open = $bindable() }: { open: boolean } = $props();

  let step = $state<1 | 2 | 3 | 4 | 5>(1);
  let csvStep = $state<CsvStep>('columns');

  let files: FileList | null = $state(null);
  let fileError: string | null = $state(null);
  const run = new ImportRun();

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

  const steps = $derived(
    isCsv
      ? (['Source', 'File', 'Columns', 'Check', 'Status'] as const)
      : platform.value === 'airtrail'
        ? (['Source', 'File', 'Options', 'Users', 'Status'] as const)
        : (['Source', 'File', 'Options', 'Status'] as const),
  );
  const displayStep = $derived.by(() => {
    if (isCsv && step === 3)
      return { columns: 3, check: 4, status: 5 }[csvStep];
    if (platform.value === 'airtrail') return step;
    return step === 5 ? 4 : step;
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

  const jobFor = (file: File, mapping?: Record<string, string>): ImportJob => {
    const options = {
      filterOwner: ownerOnly,
      airlineFromFlightNumber: matchAirlineFromFlightNumber,
      importMode,
      userMapping: mapping,
    };
    const { value } = platform;
    return {
      read: (mappings) =>
        processFile(file, value, {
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
    if (!file || fileError) return;
    originalFile = file;

    const imported = await run.open(jobFor(file), (result) => {
      // Pre-v3 AirTrail exports have no user mapping to choose.
      if (platform.value === 'airtrail' && result.exportedUsers.length > 0) {
        userMapping = Object.fromEntries(
          result.exportedUsers
            .filter((user) => user.mappedUserId)
            .map((user) => [user.id, user.mappedUserId!]),
        );
        step = 4;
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
    step = platform.value === 'airtrail' ? 5 : 4;
  };

  const handleUserMappingNext = async (mapping: Record<string, string>) => {
    userMapping = mapping;
    if (!originalFile) return;
    if (await run.start(jobFor(originalFile, mapping))) step = 5;
  };

  const closeAndReset = () => {
    run.reset();
    userMapping = {};
    files = null;
    originalFile = null;
    fileError = null;
    ownerOnly = false;
    matchAirlineFromFlightNumber = true;
    dedupeImportedFlights = true;
    restoreMode = false;
    platform = platforms[0];
    step = 1;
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
            'text-primary': displayStep === i + 1,
          })}
        >
          <div
            class={cn(
              'h-6 w-6 rounded-full border flex items-center justify-center text-[0.8rem]',
              {
                'bg-primary text-primary-foreground border-primary':
                  displayStep === i + 1,
                'text-muted-foreground border-muted': displayStep !== i + 1,
              },
            )}
            aria-current={displayStep === i + 1 ? 'step' : undefined}
          >
            {i + 1}
          </div>
          <span class="hidden sm:inline text-muted-foreground">{s}</span>
          {#if i < steps.length - 1}
            <span class="text-muted-foreground">/</span>
          {/if}
        </li>
      {/each}
    </ol>
  </nav>

  {#if step === 1}
    <!-- Step 1: Choose source/platform -->
    <div class="space-y-2">
      <h3 class="text-sm font-medium">Choose a source</h3>
      <Card class="p-3">
        <PlatformTabs bind:platform />
      </Card>
    </div>
    <div class="mt-4 flex justify-end">
      <Button onclick={() => (step = 2)}>Next</Button>
    </div>
  {:else if step === 2}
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
      onback={() => (step = 1)}
      onnext={() => (step = 3)}
    />
  {:else if step === 3 && isCsv && files?.[0]}
    <CsvImport
      file={files[0]}
      {run}
      bind:step={csvStep}
      onback={() => (step = 2)}
      onclose={closeAndReset}
    />
  {:else if step === 3}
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
      onback={() => (step = 2)}
      onimport={handleImport}
    />
  {:else if step === 4 && platform.value === 'airtrail'}
    <UserMappingStep
      exportedUsers={run.exportedUsers}
      {userMapping}
      {restoreMode}
      busy={run.busy}
      onback={() => (step = 3)}
      onnext={handleUserMappingNext}
    />
  {:else}
    <StatusStep {run} onclose={closeAndReset} />
  {/if}
</PageHeader>
