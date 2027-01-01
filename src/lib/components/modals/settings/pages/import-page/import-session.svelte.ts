import { toast } from 'svelte-sonner';

import { ImportFile, type ImportOptions } from './import-file.svelte';
import { ImportRun } from './import-run.svelte';

import { page } from '$app/state';
import { canDeduplicateOwnFlights } from '#lib/authorization/permissions.ts';
import type { CsvInput } from '#lib/import/csv/read-flights.ts';
import {
  createEmptyImportMappings,
  type ImportMappings,
  type ProcessResult,
} from '#lib/import/model.ts';
import {
  countStates,
  flightStatuses,
} from '#lib/import/review/flight-states.ts';
import { mergeResults } from '#lib/import/review/merge-results.ts';
import {
  unknownCodes,
  type UnknownKind,
} from '#lib/import/review/open-questions.ts';
import { importErrorMessage } from '#lib/import/run-import.ts';
import type { SourceValue } from '#lib/import/sources/sources.ts';
import { api } from '#lib/trpc/index.ts';

/*
 * One import, from the chosen files to the flights in AirTrail. Flights are
 * known by their place in the list of all files, so that list only changes
 * before anything is saved.
 */
export class ImportSession {
  files = $state.raw<ImportFile[]>([]);
  stage = $state<'start' | 'columns' | 'review'>('start');
  /** The spreadsheet whose columns are being matched. */
  matching = $state.raw<ImportFile | null>(null);
  options = $state.raw<ImportOptions>({
    dedupe: true,
    airlineFromFlightNumber: true,
    ownerOnly: false,
    restore: false,
  });
  /** What the user chose for codes that AirTrail doesn't know. */
  mappings = $state.raw<ImportMappings>(createEmptyImportMappings());
  /** The flights with the options and answers as they are now. */
  merged = $state.raw(mergeResults([]));
  /** The codes that were unknown before the user answered anything. */
  asked = $state.raw(mergeResults([]).unknowns);
  isReading = $state(false);
  /** An import ran, so the files and options are settled. */
  isDone = $state(false);
  /** How many of the user's flights look like duplicates. */
  duplicates = $state(0);

  readonly run = new ImportRun();

  readonly ready = $derived(
    this.files.filter((file) => file.result && !file.problem),
  );
  readonly unmatched = $derived(
    this.files.find((file) => file.isCsv && !file.columns && !file.isReading),
  );
  readonly backups = $derived(
    this.ready.filter((file) => file.result!.exportedUsers.length),
  );
  /** The backups that wait for the user to say which account is theirs. */
  readonly unknownAccounts = $derived(
    this.options.restore
      ? []
      : this.backups.filter(
          ({ result }) =>
            !result!.exportedUsers.some(
              ({ mappedUserId }) => mappedUserId === page.data.user?.id,
            ),
        ),
  );
  readonly statuses = $derived(flightStatuses(this.merged, this.run));
  readonly counts = $derived(countStates(this.statuses));
  readonly waitingAirports = $derived(
    unknownCodes(this.merged.unknowns, 'airports').length,
  );
  /** Flights an import would add, also those nobody could compare. */
  readonly fresh = $derived(
    this.counts.new + (this.run.checkFailed ? this.counts.unchecked : 0),
  );
  readonly isBusy = $derived(
    this.isReading ||
      this.run.isChecking ||
      this.files.some((file) => file.isReading),
  );

  take = async (chosen: File[]) => {
    if (!chosen.length || this.run.isSaving || this.isDone) return;
    const added = chosen.map((file) => new ImportFile(file));
    // What couldn't be read makes room for the next try.
    this.files = [...this.files.filter(({ problem }) => !problem), ...added];
    const stopsRestoring = this.files.length > 1 && this.options.restore;
    if (stopsRestoring) this.options = { ...this.options, restore: false };
    await Promise.all(added.map((file) => file.open(this.options)));
    if (!added.some((file) => this.files.includes(file))) return;

    const [only] = this.files;
    if (this.files.length === 1 && only!.isCsv) {
      this.match(only!);
      return;
    }
    // A file that AirTrail has no idea about stays on the start screen.
    if (this.stage === 'start' && this.files.some(({ source }) => source))
      this.stage = 'review';
    await this.#updateList({ reread: stopsRestoring });
  };

  remove = (files: ImportFile[]) => {
    this.files = this.files.filter((file) => !files.includes(file));
    if (this.files.length) void this.#updateList();
    else this.stage = 'start';
  };

  /** Reads files as the export of another source than AirTrail thought. */
  correct = async (files: ImportFile[], source: SourceValue) => {
    await Promise.all(files.map((file) => file.readAs(source, this.options)));
    if (source === 'csv' && files.length === 1) this.match(files[0]!);
    else await this.#updateList();
  };

  match = (file: ImportFile) => {
    this.matching = file;
    this.stage = 'columns';
  };
  leaveColumns = () => {
    const isOnlyFile = this.files.length === 1 && !this.matching?.columns;
    this.matching = null;
    if (isOnlyFile) this.files = [];
    this.stage = isOnlyFile ? 'start' : 'review';
    if (!isOnlyFile) void this.#updateList();
  };
  useColumns = (columns: CsvInput, result: ProcessResult) => {
    const file = this.matching;
    if (!file) return;
    file.columns = columns;
    file.result = result;
    this.matching = null;
    this.stage = 'review';
    void this.#updateList();
  };

  setOptions = (change: Partial<ImportOptions>) => {
    this.options = { ...this.options, ...change };
    // Who is who is a different question for one account and for all of them.
    if (change.restore !== undefined)
      for (const file of this.backups) file.users = undefined;
    // Whether to skip known flights is up to the server.
    void this.#updateList({ reread: Object.keys(change)[0] !== 'dedupe' });
  };
  /** Says who the accounts of a backup are here. */
  setUsers = (file: ImportFile, users: Record<string, string>) => {
    file.users = users;
    void this.#updateList({ reread: true });
  };
  /** Says which airport, airline or aircraft a code is. */
  answer = <Kind extends UnknownKind>(
    kind: Kind,
    code: string,
    value: ImportMappings[Kind][string] | null,
  ) => {
    const { [code]: _, ...others } = this.mappings[kind];
    this.mappings = {
      ...this.mappings,
      [kind]: value ? { ...others, [code]: value } : others,
    };
    void this.#update();
  };

  /** After a change that can leave other flights in the list than before. */
  async #updateList({ reread = false } = {}) {
    this.run.forgetChecks();
    await this.#update({ reread });
  }

  #round = 0;
  /** Reads the files with every answer, and compares their flights. */
  async #update({ reread = false } = {}) {
    const round = ++this.#round;
    this.isReading = true;
    try {
      const { ready, options, mappings } = this;
      if (reread) {
        const results = await Promise.all(
          ready.map((file) => file.read(options)),
        );
        if (round !== this.#round) return;
        for (const [at, file] of ready.entries()) file.result = results[at]!;
      }
      const hasAnswers = Object.values(mappings).some(
        (chosen) => Object.keys(chosen).length,
      );
      const results = hasAnswers
        ? await Promise.all(ready.map((file) => file.read(options, mappings)))
        : ready.map(({ result }) => result!);
      if (round !== this.#round) return;
      this.asked = mergeResults(ready.map(({ result }) => result!)).unknowns;
      this.merged = mergeResults(results);
    } catch (error) {
      console.error(error);
      if (round === this.#round)
        toast.error(importErrorMessage(error, 'Failed to read the file'));
      return;
    } finally {
      if (round === this.#round) this.isReading = false;
    }
    await this.run.check(this.#importable(), this.#comparison);
  }

  get #comparison() {
    const { dedupe, restore } = this.options;
    return { dedupe, mode: restore ? 'restore' : 'personal' } as const;
  }
  /** The flights an import can send, without those it is done with. */
  #importable() {
    return this.merged.flights
      .map((flight, index) => ({ flight, index }))
      .filter(({ index }) => {
        const { state } = this.statuses[index]!;
        return (
          !this.run.saved.has(index) &&
          state !== 'blocked' &&
          (state !== 'refused' || this.run.checks.has(index))
        );
      });
  }

  import = async () => {
    const flights = this.#importable().filter(
      ({ index }) => this.statuses[index]!.state !== 'refused',
    );
    const isComplete = await this.run.save(flights, this.#comparison);
    if (isComplete || this.run.saved.size) this.isDone = true;
    if (this.counts.added) await this.#countDuplicates();
  };
  async #countDuplicates() {
    if (!canDeduplicateOwnFlights(page.data.authorization)) return;
    try {
      this.duplicates = await api.flight.duplicateCount.query();
    } catch (error) {
      console.error(error);
    }
  }
}
