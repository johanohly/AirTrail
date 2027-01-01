import type { ZodError, ZodType } from 'zod';

export type SkippedCsvRow = {
  rowNumber: number;
  raw: Record<string, string>;
  /** Missing when the cells can't be told apart. */
  error?: ZodError;
};

export type ParseCsvResult<T> = {
  rows: T[];
  skipped: SkippedCsvRow[];
};

/** The text of the cell that starts at `start`, and where it ends. */
const readCell = (text: string, separator: string, start: number) => {
  const isEnd = (index: number) =>
    index >= text.length ||
    text[index] === separator ||
    text[index] === '\n' ||
    text[index] === '\r';

  if (text[start] === '"') {
    let quote = text.indexOf('"', start + 1);
    while (quote !== -1 && text[quote + 1] === '"')
      quote = text.indexOf('"', quote + 2);
    if (quote !== -1 && isEnd(quote + 1)) {
      const inQuotes = text.slice(start + 1, quote);
      return { cell: inQuotes.replaceAll('""', '"'), end: quote + 1 };
    }
  }

  let end = start;
  while (!isEnd(end)) end++;
  return { cell: text.slice(start, end), end };
};

/*
 * Splits the text into rows of cells, at most `limit`. A quoted cell can span
 * lines, and a spreadsheet still counts it as one row. A quote that is never
 * closed, or closed in the middle of a cell, is part of the text. Otherwise it
 * would swallow every row up to the next quote.
 */
export const splitCsvRows = (
  text: string,
  separator: string,
  limit = Infinity,
): string[][] => {
  const rows: string[][] = [];
  let cells: string[] = [];
  let at = 0;

  while (at < text.length && rows.length < limit) {
    const { cell, end } = readCell(text, separator, at);
    cells.push(cell);
    at = end;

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

/** The cells of the first row in `line`. */
export const parseCsvLine = (line: string): string[] =>
  splitCsvRows(line, ',', 1)[0] ?? [''];

/** A stray quote can split a cell, which moves every value after it. */
const hasMovedValues = (values: string[], width: number) =>
  values.slice(width).some((value) => value.trim()) &&
  values.some((value) => value.includes('"'));

export const parseCsv = <T>(
  csv: string,
  schema: ZodType<T>,
): ParseCsvResult<T> => {
  const [header, ...lines] = splitCsvRows(csv, ',').filter((cells) =>
    cells.some((cell) => cell.trim()),
  );
  const rows: T[] = [];
  const skipped: SkippedCsvRow[] = [];
  if (!header) return { rows, skipped };

  const names = header.map(sanitizeHeader);
  for (const [index, values] of lines.entries()) {
    const rowNumber = index + 1;
    const raw = Object.fromEntries(
      names.map((name, column) => [name, values[column] ?? '']),
    );
    if (hasMovedValues(values, names.length)) {
      console.warn(`Skipping CSV row ${rowNumber} with a stray quote: `, raw);
      skipped.push({ rowNumber, raw });
      continue;
    }
    const { data, error } = schema.safeParse(raw);
    if (error) {
      console.warn(`Skipping CSV row ${rowNumber}: `, raw, error);
      skipped.push({ rowNumber, raw, error });
    } else rows.push(data);
  }
  return { rows, skipped };
};

export const sanitizeHeader = (header: string) => {
  return header
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_/, '')
    .replace(/_$/, '');
};

type CsvCell = string | number | object | null | undefined;

/** Leading characters that make a spreadsheet read a cell as a formula. */
const FORMULA_PREFIXES = ['=', '+', '-', '@', '\t', '\r'];

const quote = (value: string) => `"${value.replaceAll('"', '""')}"`;

// Exports carry text other users wrote on shared flights, so a cell must not
// become a live formula when the file is opened in a spreadsheet. Numbers are
// left alone so negative values stay numeric.
export const escapeCell = (value: string | number | null | undefined) => {
  if (typeof value !== 'string') return quote(String(value ?? ''));
  return FORMULA_PREFIXES.some((prefix) => value.startsWith(prefix))
    ? quote(`'${value}`)
    : quote(value);
};

export const generateCsv = (data: Record<string, CsvCell>[]) => {
  if (!data[0]) {
    return '';
  }

  const headers = Object.keys(data[0]);
  const headerRow = headers.map((header) => `"${header}"`).join(',') + '\n';

  const rows = data.map((row) => {
    return headers
      .map((header) => {
        const value = row[header];
        if (typeof value === 'object' && value !== null) {
          return stringify(value);
        }
        return escapeCell(value);
      })
      .join(',');
  });

  return headerRow + rows.join('\n');
};

const stringify = (value: object) => {
  return quote(JSON.stringify(value).replace(/,/g, '\\,'));
};
