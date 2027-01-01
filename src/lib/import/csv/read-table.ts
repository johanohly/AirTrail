import { looksLikeValue } from './read-values';

import { splitCsvRows } from '#lib/utils/csv.ts';

export type CsvRow = {
  /** The row number a spreadsheet shows for it. */
  row: number;
  cells: string[];
  /** It has more cells than there are columns, so its values may have moved. */
  shifted: boolean;
};

export type CsvTable = {
  separator: string;
  hasHeader: boolean;
  /** Headers, or "Column 1" where a column has none. */
  names: string[];
  rows: CsvRow[];
};

// Ties go to the first. A comma is last, as it also writes decimals.
const SEPARATORS = [';', '\t', '|', ','];

/** Rows that are enough to tell which separator a file uses. */
const SAMPLE_ROWS = 20;

/** Older versions of Excel save CSV files as Windows-1252. */
export const decodeText = (bytes: ArrayBuffer): string => {
  const [first, second] = new Uint8Array(bytes);
  if (first === 0xff && second === 0xfe)
    return new TextDecoder('utf-16le').decode(bytes);
  if (first === 0xfe && second === 0xff)
    return new TextDecoder('utf-16be').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
};

const splitRows = (text: string, separator: string, limit?: number) =>
  splitCsvRows(text, separator, limit).map((cells) =>
    cells.map((cell) => cell.trim()),
  );

const detectSeparator = (text: string) => {
  let best = { separator: ',', score: 0 };
  for (const separator of SEPARATORS) {
    const rows = splitRows(text, separator, SAMPLE_ROWS).filter((cells) =>
      cells.some(Boolean),
    );
    const width = rows[0]?.length ?? 0;
    const score =
      (width - 1) * rows.filter((cells) => cells.length === width).length;
    if (score > best.score) best = { separator, score };
  }
  return best.separator;
};

/** The number of cells most rows have, for a file without names. */
const commonWidth = (rows: readonly Pick<CsvRow, 'cells'>[]) => {
  const counts = [...Map.groupBy(rows, ({ cells }) => cells.length)];
  return counts.toSorted((a, b) => b[1].length - a[1].length)[0]?.[0] ?? 0;
};

/** Reads a CSV file, whether its first row holds names or already values. */
export const readTable = (
  content: string,
  { hasHeader }: { hasHeader?: boolean } = {},
): CsvTable => {
  // Excel reads the separator from this line and doesn't show it as a row.
  const declared = /^\uFEFF?sep=(.)\r?\n/i.exec(content);
  const text = declared
    ? content.slice(declared[0].length)
    : content.replace(/^\uFEFF/, '');
  const separator = declared?.[1] ?? detectSeparator(text);

  const filled = splitRows(text, separator)
    .map((cells, index) => ({ row: index + 1, cells }))
    .filter(({ cells }) => cells.some(Boolean));
  const first = filled[0]?.cells ?? [];
  const named = hasHeader ?? !first.some(looksLikeValue);
  const rows = named ? filled.slice(1) : filled;
  // A row that is wider than the names has moved values, even if its last cell
  // is empty: nothing tells `Paris, France` from a separator at the end.
  const width = named ? first.length : commonWidth(rows);
  let columns = width;
  while (
    columns > 0 &&
    !(named && first[columns - 1]) &&
    !rows.some(({ cells }) => cells[columns - 1])
  )
    columns--;

  return {
    separator,
    hasHeader: named,
    names: Array.from(
      { length: columns },
      (_, index) => (named && first[index]) || `Column ${index + 1}`,
    ),
    rows: rows.map(({ row, cells }) => ({
      row,
      cells,
      shifted: cells.length > width,
    })),
  };
};
