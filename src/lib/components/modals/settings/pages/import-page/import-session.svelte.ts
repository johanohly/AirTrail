import { ImportFile, type ImportOptions } from './import-file.svelte';
import { ImportRun } from './import-run.svelte';

import { page } from '$app/state';
import { canDeduplicateOwnFlights } from '#lib/authorization/permissions.ts';
import type { FieldChoices, FieldId } from '#lib/import/backup-fields/model.ts';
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
import type { OptionChoices } from '#lib/import/csv/value-options.ts';
import type { SourceValue } from '#lib/import/sources/sources.ts';
import { api } from '#lib/trpc/index.ts';

const DEFAULT_OPTIONS: ImportOptions = {
  dedupe: true,
  airlineFromFlightNumber: true,
  ownerOnly: false,
  restore: false,
};

/** The flights of some files, which stay with them when the files change. */
const mergeFiles = (files: ImportFile[], results: ProcessResult[]) => ({
  ...mergeResults(results),
  files,
});
const NO_FLIGHTS = mergeFiles([], []);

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
  options = $state.raw(DEFAULT_OPTIONS);
  /** What the user chose for codes that AirTrail doesn't know. */
  mappings = $state.raw<ImportMappings>(createEmptyImportMappings());
  /** What the user chose for options that a custom field doesn't have. */
  fieldChoices = $state.raw<FieldChoices>({});
  /** The flights with the options and answers as they are now. */
  merged = $state.raw(NO_FLIGHTS);
  /** The same flights without the answers, which say what was unknown. */
  unanswered = $state.raw(NO_FLIGHTS);
  isReading = $state(false);
  /** Why the files couldn't be read again. `retry` is the way out. */
  readProblem = $state<string | null>(null);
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
          (file) =>
            !file.result!.exportedUsers.some(
              (account) => file.userOf(account) === page.data.user?.id,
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
    if (this.files.length > 1) this.#stopRestoring();
    await this.#readNew((options) =>
      Promise.all(added.map((file) => file.open(options))),
    );
    if (!added.some((file) => this.files.includes(file))) return;

    const [only] = this.files;
    if (this.files.length === 1 && only!.isCsv) {
      this.match(only!);
      return;
    }
    // A file that AirTrail has no idea about stays on the start screen.
    if (this.stage === 'start' && this.files.some(({ source }) => source))
      this.stage = 'review';
    await this.#updateList();
  };

  remove = (files: ImportFile[]) => {
    this.files = this.files.filter((file) => !files.includes(file));
    if (this.files.length) void this.#updateList();
    else this.#startOver();
  };

  /** Reads files as the export of another source than AirTrail thought. */
  correct = async (files: ImportFile[], source: SourceValue) => {
    this.#stopRestoring();
    await this.#readNew((options) =>
      Promise.all(files.map((file) => file.readAs(source, options))),
    );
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
    if (isOnlyFile) {
      this.#startOver();
      return;
    }
    this.stage = 'review';
    void this.#updateList();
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
    if (change.dedupe === undefined) this.#needsReread = true;
    void this.#updateList();
  };
  /** Says who the accounts of a backup are here. */
  setUsers = (file: ImportFile, users: Record<string, string>) => {
    file.users = users;
    this.#needsReread = true;
    void this.#updateList();
  };
  /** Until then, only your own account is matched with a user here. */
  readonly canChooseUsers = $derived(
    (!this.isReading && !this.readProblem) ||
      this.backups.every(({ users }) => users),
  );
  /** Says who one account of a backup is, when all of them are restored. */
  setUser = (file: ImportFile, account: string, user: string) => {
    if (!this.canChooseUsers) return;
    const others = file.result!.exportedUsers.filter(
      ({ id }) => id !== account,
    );
    const users = others.map((other) => [other.id, file.userOf(other)]);
    this.setUsers(
      file,
      Object.fromEntries([...users, [account, user]].filter(([, to]) => to)),
    );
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
  chooseOptions = (field: FieldId, choices: OptionChoices) => {
    this.fieldChoices = { ...this.fieldChoices, [field]: choices };
    void this.#update();
  };
  /** Values of a backup can have a place now that they didn't have before. */
  useNewFields = () => {
    this.#needsReread = true;
    void this.#update();
  };
  retry = () => void this.#update();

  /** Nothing of the files before may reach the next ones. */
  #startOver() {
    this.#round++;
    this.run.forget();
    this.files = [];
    this.stage = 'start';
    this.options = DEFAULT_OPTIONS;
    this.mappings = createEmptyImportMappings();
    this.fieldChoices = {};
    this.merged = NO_FLIGHTS;
    this.unanswered = NO_FLIGHTS;
    this.isReading = false;
    this.readProblem = null;
    this.#needsReread = false;
  }
  /** Restoring is for a backup on its own, as it applies to all flights. */
  #stopRestoring() {
    if (!this.options.restore) return;
    this.options = { ...this.options, restore: false };
    for (const file of this.files) file.users = undefined;
    this.#needsReread = true;
  }
  /** Reads files for the first time, while the options can still change. */
  async #readNew(read: (options: ImportOptions) => Promise<unknown>) {
    const { options } = this;
    await read(options);
    if (options !== this.options) this.#needsReread = true;
  }

  #round = 0;
  /** An option changed since the files were read, also if that was cut off. */
  #needsReread = false;
  /** The flights on the screen are not those of the files any more. */
  #isOtherList = false;

  async #updateList() {
    this.#isOtherList = true;
    await this.#update();
  }

  /** Reads the files with every option and answer, and compares them. */
  async #update() {
    const round = ++this.#round;
    this.isReading = true;
    this.readProblem = null;
    try {
      await this.#read(() => round === this.#round);
    } catch (error) {
      if (round !== this.#round) return;
      console.error(error);
      this.readProblem = importErrorMessage(error, "The files can't be read");
      // Flights from before a change must not be imported after it.
      if (this.#isOtherList) this.#show(NO_FLIGHTS, NO_FLIGHTS);
    }
    if (round !== this.#round) return;
    this.isReading = false;
    if (!this.readProblem)
      await this.run.check(this.#importable(), this.#comparison);
  }

  async #read(isCurrent: () => boolean) {
    const { ready, options, mappings, fieldChoices } = this;
    if (this.#needsReread) {
      const results = await Promise.all(
        ready.map((file) => file.read(options)),
      );
      if (!isCurrent()) return;
      for (const [at, file] of ready.entries()) file.result = results[at]!;
      this.#needsReread = false;
    }
    const unanswered = ready.map(({ result }) => result!);
    const hasAnswers = [...Object.values(mappings), fieldChoices].some(
      (chosen) => Object.keys(chosen).length,
    );
    const answered = hasAnswers
      ? await Promise.all(
          ready.map((file) => file.read(options, mappings, fieldChoices)),
        )
      : unanswered;
    if (!isCurrent()) return;
    this.#show(mergeFiles(ready, answered), mergeFiles(ready, unanswered));
  }

  #show(merged: typeof NO_FLIGHTS, unanswered: typeof NO_FLIGHTS) {
    // What is known about a flight goes by its place in the list.
    if (this.#isOtherList) this.run.forget();
    this.#isOtherList = false;
    this.merged = merged;
    this.unanswered = unanswered;
  }

  get #comparison() {
    const { dedupe, restore } = this.options;
    return { dedupe, mode: restore ? 'restore' : 'personal' } as const;
  }
  /** The flights that are complete enough to send, and not saved yet. */
  #importable() {
    return this.merged.flights
      .map((flight, index) => ({ flight, index }))
      .filter(
        ({ flight, index }) =>
          flight.from &&
          flight.to &&
          this.statuses[index]!.state !== 'blocked' &&
          !this.run.saved.has(index),
      );
  }

  import = async () => {
    if (this.isBusy || this.readProblem) return;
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
