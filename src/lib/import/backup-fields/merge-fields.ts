import type { BackupFields, FieldId } from './model';

const at = (flights: readonly number[], offset: number) =>
  flights.map((index) => index + offset);

/** Joins what backups say about the same field, whose flights are in `flights`. */
const joinById = <Entry extends { id: FieldId; flights: number[] }>(
  entries: readonly Entry[],
  join: (first: Entry, other: Entry) => Partial<Entry> = () => ({}),
): Entry[] => {
  const joined = new Map<FieldId, Entry>();
  for (const entry of entries) {
    const first = joined.get(entry.id);
    joined.set(
      entry.id,
      first
        ? {
            ...first,
            ...join(first, entry),
            flights: [...first.flights, ...entry.flights],
          }
        : entry,
    );
  }
  return [...joined.values()];
};

/** The custom fields of several backups, for one list of all their flights. */
export const mergeBackupFields = (
  files: readonly { backupFields?: BackupFields; offset: number }[],
): BackupFields => {
  const all = files.flatMap(({ backupFields, offset }) =>
    backupFields ? [{ ...backupFields, offset }] : [],
  );
  const placed = <Entry extends { flights: number[] }>(
    entriesOf: (file: BackupFields) => readonly Entry[],
  ) =>
    all.flatMap((file) =>
      entriesOf(file).map((entry) => ({
        ...entry,
        flights: at(entry.flights, file.offset),
      })),
    );
  return {
    fields: [
      ...new Map(
        all.flatMap(({ fields }) => fields).map((field) => [field.id, field]),
      ).values(),
    ],
    names: Object.assign({}, ...all.map(({ names }) => names)),
    // What a newer backup says about a field is better than a guess.
    missing: joinById(
      placed(({ missing }) => missing),
      (first, other) => (first.isSuggested ? other : first),
    ),
    missingOptions: joinById(
      placed((file) => file.missingOptions),
      (first, other) => ({
        values: [...new Set([...first.values, ...other.values])],
      }),
    ),
    problems: placed(({ problems }) => problems),
  };
};
