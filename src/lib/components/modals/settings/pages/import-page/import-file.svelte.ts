import type { FieldChoices } from '#lib/import/backup-fields/model.ts';
import type { CsvInput } from '#lib/import/csv/read-flights.ts';
import { readFlights } from '#lib/import/csv/read-flights.ts';
import { decodeText, readTable } from '#lib/import/csv/read-table.ts';
import { processFile } from '#lib/import/index.ts';
import type {
  ExportedImportUser,
  ImportMappings,
  ProcessResult,
} from '#lib/import/model.ts';
import { importErrorMessage } from '#lib/import/run-import.ts';
import { recognizeSource } from '#lib/import/sources/recognize-source.ts';
import { sourceOf, type SourceValue } from '#lib/import/sources/sources.ts';

export type ImportOptions = {
  dedupe: boolean;
  airlineFromFlightNumber: boolean;
  /** Leaves out flights the file marks as someone else's. */
  ownerOnly: boolean;
  /** Every user of a backup, instead of only the one importing it. */
  restore: boolean;
};

/** One chosen file: what it is, and the flights in it. */
export class ImportFile {
  readonly name: string;
  source = $state<SourceValue | null>(null);
  isReading = $state(true);
  /** Why there are no flights to show. */
  problem = $state<string | null>(null);
  /** The source whose export steps help with the problem. */
  help = $state<SourceValue | null>(null);
  /** The flights as the file has them, before any answer of the user. */
  result = $state.raw<ProcessResult | null>(null);
  /** How many of the flights are someone else's. */
  othersCount = $state(0);
  /** The rows of a spreadsheet, before its columns are matched. */
  rowCount = $state(0);
  /** What the columns of a spreadsheet mean. */
  columns = $state.raw<CsvInput | null>(null);
  /** Who the accounts of a backup are here, by their id in the backup. */
  users = $state.raw<Record<string, string>>();
  content = '';

  readonly #file: File;
  #round = 0;

  constructor(file: File) {
    this.#file = file;
    this.name = file.name;
  }

  readonly isCsv = $derived(this.source === 'csv');
  readonly settings = $derived(this.source && sourceOf(this.source).options);

  async open(options: ImportOptions) {
    let recognized: ReturnType<typeof recognizeSource>;
    try {
      this.content = decodeText(await this.#file.arrayBuffer());
      recognized = recognizeSource(this.content);
    } catch (error) {
      console.error(error);
      this.#stop("AirTrail can't open this file. Choose it again");
      return;
    }
    if (recognized.source) await this.readAs(recognized.source, options);
    else this.#stop(recognized.problem, recognized.help);
  }

  #stop(problem: string, help: SourceValue | null = null) {
    this.problem = problem;
    this.help = help;
    this.isReading = false;
  }

  /** Reads the file as the export of `source`, whatever it looks like. */
  async readAs(source: SourceValue, options: ImportOptions) {
    const round = ++this.#round;
    this.source = source;
    this.problem = null;
    this.result = null;
    this.columns = null;
    this.users = undefined;
    this.othersCount = 0;
    this.isReading = true;
    try {
      if (source === 'csv') {
        this.rowCount = readTable(this.content).rows.length;
        return;
      }
      const all = await this.read({ ...options, ownerOnly: false });
      const own = sourceOf(source).options.filterOwner
        ? await this.read({ ...options, ownerOnly: true })
        : all;
      if (round !== this.#round) return;
      this.othersCount = all.flights.length - own.flights.length;
      this.result = options.ownerOnly ? own : all;
      // A backup of someone with another name here waits for that answer.
      if (!all.flights.length && !all.exportedUsers.length)
        this.problem = "AirTrail can't find flights in this file";
    } catch (error) {
      console.error(error);
      if (round === this.#round)
        this.problem = importErrorMessage(error, "The file can't be read");
    } finally {
      if (round === this.#round) this.isReading = false;
    }
  }

  /** Who an account of a backup is here, by the last choice of the user. */
  userOf({ id, mappedUserId }: ExportedImportUser): string | null {
    return this.users ? (this.users[id] ?? null) : mappedUserId;
  }

  /** The flights with the options and answers as they are now. */
  read(
    options: ImportOptions,
    mappings?: ImportMappings,
    fieldChoices?: FieldChoices,
  ): Promise<ProcessResult> {
    if (this.columns) return readFlights(this.columns, mappings);
    const { source } = this;
    if (!source || source === 'csv')
      throw new Error('The columns of this file are not chosen yet');
    return processFile(this.content, source, {
      filterOwner: options.ownerOnly,
      airlineFromFlightNumber: options.airlineFromFlightNumber,
      importMode: options.restore ? 'restore' : 'personal',
      userMapping: this.users,
      airportMapping: mappings?.airports,
      airlineMapping: mappings?.airlines,
      aircraftMapping: mappings?.aircraft,
      fieldChoices,
    });
  }
}
