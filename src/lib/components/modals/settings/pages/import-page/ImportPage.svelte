<script lang="ts">
  import { Info } from '@o7/icon/lucide';
  import { toast } from 'svelte-sonner';

  import { PageHeader } from '../';

  import FileStep from './FileStep.svelte';
  import OptionsStep from './OptionsStep.svelte';
  import PlatformTabs from './PlatformTabs.svelte';
  import StatusStep from './StatusStep.svelte';
  import UserMappingStep from './UserMappingStep.svelte';

  import type { ImportFailure } from './';

  import { page } from '$app/state';
  import { canRestoreAllFlights } from '#lib/authorization/permissions.ts';
  import * as Alert from '#lib/components/ui/alert/index.ts';
  import { Button } from '#lib/components/ui/button/index.ts';
  import { Card } from '#lib/components/ui/card/index.ts';
  import { processFile } from '#lib/import/index.ts';
  import {
    batchFlights,
    createEmptyImportMappings,
    createEmptyImportUnknowns,
    getOutstandingUnknowns,
    getPendingFlights,
    mergeImportMappings,
    type ImportMappings,
    type ImportUnknowns,
    type IndexedFlight,
  } from '#lib/import/model.ts';
  import { platforms, type Platform } from '#lib/import/platforms.ts';
  import {
    preloadStampCard,
    notifySaved,
    openStamp,
    stampLink,
    newStamp,
  } from '#lib/components/recap/home/save-confirmation.svelte.ts';
  import { flightAddedState } from '#lib/state.svelte.ts';
  import { trpc } from '#lib/trpc/index.ts';
  import { invalidateFlightData } from '#lib/trpc/invalidation.ts';
  import { cn, pluralize } from '#lib/utils/index.ts';
  import { getErrorText } from '#lib/utils/error.ts';

  let { open = $bindable() }: { open: boolean } = $props();

  let step = $state<1 | 2 | 3 | 4 | 5>(1);

  let files: FileList | null = $state(null);
  let originalFile: File | null = $state(null);
  let fileError: string | null = $state(null);

  let importing = $state(false);
  let importedCount = $state(0);
  let updatedCount = $state(0);
  let skippedRows = $state(0);
  let importFailures = $state<ImportFailure[]>([]);
  let unknowns = $state<ImportUnknowns>(createEmptyImportUnknowns());
  let exportedUsers = $state<
    {
      id: string;
      username: string;
      displayName: string;
      mappedUserId: string | null;
    }[]
  >([]);

  let platform = $state<Platform>(platforms[0]);
  let userMapping = $state<Record<string, string>>({});
  let appliedMappings = $state<ImportMappings>(createEmptyImportMappings());
  const handledFlightIndices = new Set<number>();
  let ownerOnly = $state(false);
  let matchAirlineFromFlightNumber = $state(true);
  let dedupeImportedFlights = $state(true);
  let restoreMode = $state(false);

  const importMode = $derived<'personal' | 'restore'>(
    platform.value === 'airtrail' && restoreMode ? 'restore' : 'personal',
  );
  const canRestore = $derived(canRestoreAllFlights(page.data.authorization));

  const steps = $derived(
    platform.value === 'airtrail'
      ? (['Source', 'File', 'Options', 'Users', 'Status'] as const)
      : (['Source', 'File', 'Options', 'Status'] as const),
  );
  const displayStep = $derived(
    platform.value === 'airtrail' ? step : step === 5 ? 4 : step,
  );

  const validateFile = () => {
    const file = files?.[0];
    if (!file) return;

    if (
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
  const createMany = trpc.flight.createMany.mutation();

  const getImportErrorMessage = (
    error: unknown,
    fallback = 'Unknown import error',
  ) => {
    return getErrorText(error) || fallback;
  };

  const refreshImportedFlights = async () => {
    await invalidateFlightData();
    flightAddedState.added = true;
  };

  const importBatch = async (
    batch: IndexedFlight[],
  ): Promise<{
    inserted: number;
    updated: number;
    attached: number;
    failures: ImportFailure[];
  }> => {
    if (!batch.length)
      return { inserted: 0, updated: 0, attached: 0, failures: [] };

    try {
      const stats = await $createMany.mutateAsync({
        flights: batch.map(({ flight }) => flight),
        dedupe: dedupeImportedFlights,
        mode: importMode,
      });

      return {
        inserted: stats?.insertedFlights ?? 0,
        updated: stats?.updatedFlights ?? 0,
        attached: stats?.attachedPassengers ?? 0,
        failures: [],
      };
    } catch (error) {
      if (batch.length === 1) {
        return {
          inserted: 0,
          updated: 0,
          attached: 0,
          failures: [
            {
              index: batch[0]!.index,
              message: getImportErrorMessage(error),
            },
          ],
        };
      }

      // Split along date and route groups where possible, so a retry doesn't
      // separate look-alikes the server only tells apart within one request.
      const middle = Math.floor(batch.length / 2);
      const grouped = batchFlights(batch, Math.ceil(batch.length / 2));
      const parts =
        grouped.length > 1
          ? grouped
          : [batch.slice(0, middle), batch.slice(middle)];
      const results = [];
      for (const part of parts) results.push(await importBatch(part));

      return {
        inserted: results.reduce((sum, r) => sum + r.inserted, 0),
        updated: results.reduce((sum, r) => sum + r.updated, 0),
        attached: results.reduce((sum, r) => sum + r.attached, 0),
        failures: results.flatMap((r) => r.failures),
      };
    }
  };

  const executeImport = async (mapping?: {
    mappings?: ImportMappings;
    userMapping?: Record<string, string>;
    allowUnmappedOptional?: boolean;
  }) => {
    if (!originalFile) return;

    const result = await processFile(originalFile, platform.value, {
      filterOwner: ownerOnly,
      airlineFromFlightNumber: matchAirlineFromFlightNumber,
      importMode,
      airportMapping: mapping?.mappings?.airports,
      airlineMapping: mapping?.mappings?.airlines,
      aircraftMapping: mapping?.mappings?.aircraft,
      userMapping: mapping?.userMapping,
    });

    const { flights } = result;
    if (!flights.length) {
      toast.info('No new flights to import');
      unknowns = result.unknowns;
      exportedUsers = result.exportedUsers;
      skippedRows = result.skippedRows ?? 0;
      importFailures = [];
      if (skippedRows > 0) {
        toast.warning(
          `Skipped ${skippedRows} ${pluralize(skippedRows, 'row')} that could not be parsed`,
        );
      }
      return;
    }

    // Keep unresolved flights pending for review. Once the user continues,
    // airlines and aircraft may remain empty, but airports still block import.
    const nextUnknowns = result.unknowns;
    const flightsToImport = getPendingFlights(
      flights,
      nextUnknowns,
      handledFlightIndices,
      {
        allowUnknownAirlines: mapping?.allowUnmappedOptional,
        allowUnknownAircraft: mapping?.allowUnmappedOptional,
      },
    );

    preloadStampCard();
    // Send flights in batches to avoid exceeding the server body size limit
    const BATCH_SIZE = 50;
    let inserted = 0;
    let updated = 0;
    let attached = 0;
    const failures: ImportFailure[] = [];
    for (const batch of batchFlights(flightsToImport, BATCH_SIZE)) {
      const result = await importBatch(batch);
      inserted += result.inserted;
      updated += result.updated;
      attached += result.attached;
      failures.push(...result.failures);
      const failedIndices = new Set(
        result.failures.map((failure) => failure.index),
      );
      for (const { index } of batch) {
        if (!failedIndices.has(index)) handledFlightIndices.add(index);
      }
    }
    if (inserted > 0 || updated > 0 || attached > 0) {
      await refreshImportedFlights();
    }

    unknowns = getOutstandingUnknowns(nextUnknowns, handledFlightIndices);
    exportedUsers = result.exportedUsers;
    skippedRows = result.skippedRows ?? 0;
    importFailures = failures;

    importedCount = mapping ? importedCount + inserted : inserted;
    updatedCount = mapping ? updatedCount + updated : updated;
    if (inserted > 0) {
      void notifySaved(`Imported ${inserted} ${pluralize(inserted, 'flight')}`);
    }
    if (updated > 0) {
      toast.success(`Updated ${updated} ${pluralize(updated, 'flight')}`);
    }
    if (inserted === 0 && updated === 0 && failures.length === 0) {
      toast.info('No new flights to import');
    }
    if (skippedRows > 0) {
      toast.warning(
        `Skipped ${skippedRows} ${pluralize(skippedRows, 'row')} that could not be parsed`,
      );
    }
    if (failures.length > 0) {
      toast.error(
        `Skipped ${failures.length} ${pluralize(failures.length, 'flight')} with validation errors`,
      );
    }
  };

  const handleImport = async () => {
    const file = files?.[0];
    if (!file || fileError) return;

    importing = true;
    originalFile = file;
    handledFlightIndices.clear();

    try {
      const result = await processFile(file, platform.value, {
        filterOwner: ownerOnly,
        airlineFromFlightNumber: matchAirlineFromFlightNumber,
        importMode,
      });

      exportedUsers = result.exportedUsers;

      // Pre-v3 AirTrail exports have no user mapping to choose.
      if (platform.value === 'airtrail' && result.exportedUsers.length > 0) {
        userMapping = Object.fromEntries(
          result.exportedUsers
            .filter((user) => user.mappedUserId)
            .map((user) => [user.id, user.mappedUserId!]),
        );
        files = null;
        importing = false;
        step = 4;
        return;
      }

      if (!result.flights.length) {
        toast.error('No flights found in the file');
        files = null;
        importing = false;
        return;
      }

      await executeImport();
      files = null;
      importing = false;
      step = platform.value === 'airtrail' ? 5 : 4;
    } catch (error) {
      toast.error(getImportErrorMessage(error, 'Failed to import file'));
      console.error(error);
      importing = false;
    }
  };

  const handleUserMappingNext = async (mapping: Record<string, string>) => {
    userMapping = mapping;
    importing = true;
    try {
      await executeImport({ userMapping: mapping });
      step = 5;
    } catch (error) {
      toast.error(getImportErrorMessage(error, 'Failed to import file'));
      console.error(error);
    } finally {
      importing = false;
    }
  };

  const handleImportRemaining = async (
    pendingMappings: ImportMappings,
  ): Promise<boolean> => {
    if (!originalFile) return false;
    const nextMappings = mergeImportMappings(appliedMappings, pendingMappings);

    importing = true;
    try {
      await executeImport({
        mappings: nextMappings,
        userMapping,
        allowUnmappedOptional: true,
      });
      appliedMappings = nextMappings;
      return true;
    } catch (error) {
      toast.error(
        getImportErrorMessage(error, 'Failed to import remaining flights'),
      );
      console.error(error);
      return false;
    } finally {
      importing = false;
    }
  };

  const closeAndReset = () => {
    unknowns = createEmptyImportUnknowns();
    exportedUsers = [];
    userMapping = {};
    appliedMappings = createEmptyImportMappings();
    handledFlightIndices.clear();
    importedCount = 0;
    updatedCount = 0;
    skippedRows = 0;
    importFailures = [];
    files = null;
    originalFile = null;
    fileError = null;
    importing = false;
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
      canNext={canImport}
      onback={() => (step = 1)}
      onnext={() => (step = 3)}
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
      {importing}
      {canImport}
      onback={() => (step = 2)}
      onimport={handleImport}
    />
  {:else if step === 4 && platform.value === 'airtrail'}
    <UserMappingStep
      {exportedUsers}
      {userMapping}
      {restoreMode}
      busy={importing}
      onback={() => (step = 3)}
      onnext={handleUserMappingNext}
    />
  {:else}
    <!-- Settings traps focus, so the stamp link must also be reachable here. -->
    <div role="status" class="sr-only focus-within:not-sr-only">
      {#if newStamp.notice}
        <a
          href={stampLink(newStamp.notice)}
          onclick={openStamp}
          onfocus={() => {
            newStamp.importFocused = true;
          }}
          onblur={() => {
            newStamp.importFocused = false;
          }}
        >
          {newStamp.notice.title}. {newStamp.notice.note}
        </a>
      {/if}
    </div>
    <StatusStep
      {importedCount}
      {updatedCount}
      {skippedRows}
      {importFailures}
      {unknowns}
      busy={importing}
      onimportremaining={handleImportRemaining}
      onclose={closeAndReset}
    />
  {/if}
</PageHeader>
