import { looksLikeValue } from './read-values';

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
export const decodeCsv = (bytes: ArrayBuffer): string => {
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

/*
 * Splits the text into rows of cells, at most `limit`. A quoted cell can span
 * lines, and a spreadsheet still counts it as one row. A quote that is never
 * closed, or closed in the middle of a cell, is part of the text. Otherwise it
 * would swallow every row up to the next quote.
 */
const splitRows = (text: string, separator: string, limit = Infinity) => {
  const rows: string[][] = [];
  let cells: string[] = [];
  let at = 0;

  const isEnd = (index: number) =>
    index >= text.length ||
    text[index] === separator ||
    text[index] === '\n' ||
    text[index] === '\r';

  const quotedEnd = (start: number) => {
    let quote = text.indexOf('"', start + 1);
    while (quote !== -1 && text[quote + 1] === '"')
      quote = text.indexOf('"', quote + 2);
    return quote !== -1 && isEnd(quote + 1) ? quote : null;
  };

  while (at < text.length && rows.length < limit) {
    const quote = text[at] === '"' ? quotedEnd(at) : null;
    if (quote !== null) {
      cells.push(
        text
          .slice(at + 1, quote)
          .replaceAll('""', '"')
          .trim(),
      );
      at = quote + 1;
    } else {
      const start = at;
      while (!isEnd(at)) at++;
      cells.push(text.slice(start, at).trim());
    }

    if (text[at] === separator) {
      at++;
      // A separator at the very end still opens one more, empty cell.
      if (at < text.length) continue;
      cells.push('');
    }
    rows.push(cells);
    cells = [];
    if (text[at] === '\r' && text[at + 1] === '\n') at++;
    at++;
  }
  return rows;
};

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

/** How many columns there are, also when the header leaves the last ones out. */
const tableWidth = (
  header: string[],
  rows: readonly Pick<CsvRow, 'cells'>[],
) => {
  const widths = new Map<number, number>();
  for (const { cells } of rows)
    widths.set(cells.length, (widths.get(cells.length) ?? 0) + 1);
  const common = [...widths].find(([, count]) => count > rows.length / 2);
  return Math.max(header.length, common?.[0] ?? 0);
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
  const width = tableWidth(first, rows);
  // Some programs end every row with a separator, which isn't a column.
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
