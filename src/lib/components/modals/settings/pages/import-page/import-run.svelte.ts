import { toast } from 'svelte-sonner';

import {
  notifySaved,
  preloadStampCard,
} from '#lib/components/recap/home/save-confirmation.svelte.ts';
import {
  createEmptyImportMappings,
  createEmptyImportUnknowns,
  mergeImportMappings,
  type ExportedImportUser,
  type ImportMappings,
  type ImportUnknowns,
  type ProcessResult,
  type RowProblem,
} from '#lib/import/model.ts';
import {
  importErrorMessage,
  runImport,
  type ImportFailure,
} from '#lib/import/run-import.ts';
import { flightAddedState } from '#lib/state.svelte.ts';
import { api } from '#lib/trpc/index.ts';
import { invalidateFlightData } from '#lib/trpc/invalidation.ts';
import { pluralize } from '#lib/utils/index.ts';

/** How to read and save the flights of one file. */
export type ImportJob = {
  read: (mappings?: ImportMappings) => Promise<ProcessResult>;
  dedupe: boolean;
  mode: 'personal' | 'restore';
};

/*
 * One file on its way into AirTrail, from any source. The flights that can't
 * be saved yet, because AirTrail doesn't know their airport or aircraft, follow
 * with `importRemaining` once the user has mapped them.
 */
export class ImportRun {
  busy = $state(false);
  importedCount = $state(0);
  updatedCount = $state(0);
  skippedRows = $state(0);
  rowProblems = $state.raw<RowProblem[]>([]);
  failures = $state.raw<ImportFailure[]>([]);
  unknowns = $state.raw<ImportUnknowns>(createEmptyImportUnknowns());
  exportedUsers = $state.raw<ExportedImportUser[]>([]);
  /** How many of the flights being saved are done. */
  progress = $state.raw<{ done: number; total: number } | null>(null);

  #job: ImportJob | null = null;
  #appliedMappings = createEmptyImportMappings();
  readonly #handled = new Set<number>();

  reset() {
    this.busy = false;
    this.importedCount = 0;
    this.updatedCount = 0;
    this.skippedRows = 0;
    this.rowProblems = [];
    this.failures = [];
    this.unknowns = createEmptyImportUnknowns();
    this.exportedUsers = [];
    this.progress = null;
    this.#job = null;
    this.#appliedMappings = createEmptyImportMappings();
    this.#handled.clear();
  }

  /** Runs `action` as busy, and shows the error if it fails. */
  async #attempt(
    action: () => Promise<boolean>,
    message: string,
  ): Promise<boolean> {
    this.busy = true;
    try {
      return await action();
    } catch (error) {
      toast.error(importErrorMessage(error, message));
      console.error(error);
      return false;
    } finally {
      this.busy = false;
      this.progress = null;
    }
  }

  /*
   * Starts over with a file. `isReady` looks at what it holds before anything
   * is saved, and can hold the import back. False when nothing was saved.
   */
  start(
    job: ImportJob,
    isReady: (result: ProcessResult) => boolean = () => true,
  ): Promise<boolean> {
    return this.#attempt(async () => {
      this.#job = job;
      this.#handled.clear();
      this.#appliedMappings = createEmptyImportMappings();
      this.importedCount = 0;
      this.updatedCount = 0;
      const result = await job.read();
      this.exportedUsers = result.exportedUsers;
      if (!isReady(result)) return false;
      await this.#save(job, result);
      return true;
    }, 'Failed to import file');
  }

  importRemaining(pending: ImportMappings): Promise<boolean> {
    return this.#attempt(async () => {
      if (!this.#job) return false;
      const mappings = mergeImportMappings(this.#appliedMappings, pending);
      await this.#save(this.#job, await this.#job.read(mappings), {
        // Mapping what is left means that the rest can stay empty.
        allowUnmappedOptional: true,
      });
      this.#appliedMappings = mappings;
      return true;
    }, 'Failed to import remaining flights');
  }

  async #save(
    { dedupe, mode }: ImportJob,
    result: ProcessResult,
    { allowUnmappedOptional = false } = {},
  ) {
    this.exportedUsers = result.exportedUsers;
    this.skippedRows = result.skippedRows ?? 0;
    this.rowProblems = result.rowProblems ?? [];

    if (!result.flights.length) {
      toast.info('No new flights to import');
      this.unknowns = result.unknowns;
      this.failures = [];
      this.#warnAboutSkippedRows();
      return;
    }

    preloadStampCard();
    const { inserted, updated, attached, failures, unknowns } = await runImport(
      result,
      {
        handled: this.#handled,
        allowUnmappedOptional,
        send: (flights) =>
          api.flight.createMany.mutate({ flights, dedupe, mode }),
        onprogress: (done, total) => (this.progress = { done, total }),
      },
    );
    if (inserted > 0 || updated > 0 || attached > 0) {
      // The flights are saved, also when showing them fails.
      await invalidateFlightData().catch(console.error);
      flightAddedState.added = true;
    }

    this.unknowns = unknowns;
    this.importedCount += inserted;
    this.updatedCount += updated;
    const { sources } = result;
    if (sources) {
      this.failures = [];
      this.rowProblems = [
        ...this.rowProblems,
        ...failures.map(({ index, message }) => ({
          row: sources[index]!.row,
          message: `${message}. The flight isn't imported.`,
          skipped: true,
        })),
      ].toSorted((a, b) => a.row - b.row);
    } else {
      this.failures = failures;
    }

    if (inserted > 0) {
      void notifySaved(`Imported ${inserted} ${pluralize(inserted, 'flight')}`);
    }
    if (updated > 0) {
      toast.success(`Updated ${updated} ${pluralize(updated, 'flight')}`);
    }
    if (inserted === 0 && updated === 0 && failures.length === 0) {
      toast.info('No new flights to import');
    }
    this.#warnAboutSkippedRows();
    if (failures.length > 0) {
      toast.error(
        `Skipped ${failures.length} ${pluralize(failures.length, 'flight')} with validation errors`,
      );
    }
  }

  #warnAboutSkippedRows() {
    if (this.skippedRows === 0) return;
    toast.warning(
      `Skipped ${this.skippedRows} ${pluralize(this.skippedRows, 'row')} that could not be parsed`,
    );
  }
}
