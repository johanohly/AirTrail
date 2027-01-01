import { ZodError, type ZodType } from 'zod';

export type SkippedCsvRow = {
  rowNumber: number;
  raw: Record<string, string>;
  error: ZodError;
};

export type ParseCsvResult<T> = {
  rows: T[];
  skipped: SkippedCsvRow[];
};

export const parseCsv = <T>(
  csv: string,
  schema: ZodType<T>,
): ParseCsvResult<T> => {
  const lines = parseCsvLines(csv);
  if (lines.length < 2) {
    return { rows: [], skipped: [] };
  }

  // @ts-expect-error - clearly checking for length above
  const headers = parseCsvLine(lines[0]).map(sanitizeHeader);
  const rows: T[] = [];
  const skipped: SkippedCsvRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i]!;
    const values = parseCsvLine(line);

    const raw = headers.reduce<Record<string, string>>((acc, header, j) => {
      acc[header] = values[j] ?? '';
      return acc;
    }, {});

    const result = schema.safeParse(raw);
    if (result.success) {
      rows.push(result.data);
    } else {
      console.warn(`Skipping CSV row ${i}: `, raw, result.error);
      skipped.push({ rowNumber: i, raw, error: result.error });
    }
  }

  return { rows, skipped };
};

const parseCsvLines = (csv: string) => {
  const lines: string[] = [];
  let currentLine = '';

  const rawLines = csv.split('\n').filter((line) => line.trim() !== '');
  let insideQuotes = false;

  for (const rawLine of rawLines) {
    if (insideQuotes) {
      currentLine += '\n' + rawLine;
    } else {
      currentLine = rawLine;
    }

    const quoteCount = (rawLine.match(/"/g) || []).length;

    if (quoteCount % 2 === 1) {
      insideQuotes = !insideQuotes;
    }

    if (!insideQuotes) {
      lines.push(currentLine);
      currentLine = '';
    }
  }

  return lines;
};

export const parseCsvLine = (line: string): string[] => {
  const regex = /(?:,|\r?\n|^)(?:"([^"]*(?:""[^"]*)*)"|([^",\r\n]*))/g;
  const fields: string[] = [];
  let match: RegExpExecArray | null;

  while ((match = regex.exec(line)) !== null) {
    const value =
      match[1] !== undefined
        ? match[1].replace(/""/g, '"') // Unescape double quotes inside quoted fields
        : match[2];
    fields.push(value || '');
    // An empty match would be found at the same place forever.
    if (match[0] === '') regex.lastIndex++;
  }

  return fields;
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
