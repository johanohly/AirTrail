import { describe, expect, it } from 'vitest';

import { decodeCsv, readTable } from './read-table';

const bytes = (...values: number[]) => new Uint8Array(values).buffer;
const cells = (content: string) =>
  readTable(content).rows.map(({ cells }) => cells);

describe('decodeCsv', () => {
  it('reads UTF-8, and anything else as Windows-1252', () => {
    expect(decodeCsv(new TextEncoder().encode('Zürich').buffer)).toBe('Zürich');
    expect(decodeCsv(bytes(0x5a, 0xfc, 0x72, 0x69, 0x63, 0x68))).toBe('Zürich');
    expect(decodeCsv(bytes(0xff, 0xfe, 0xfc, 0x00))).toBe('ü');
  });
});

describe('readTable', () => {
  it.each([';', ',', '\t', '|'])('detects "%s" as the separator', (mark) => {
    const table = readTable(
      [
        ['Date', 'From', 'To'],
        ['17.02.2010', 'LSZB', 'LSZS'],
      ]
        .map((row) => row.join(mark))
        .join('\r\n'),
    );
    expect(table).toMatchObject({
      separator: mark,
      names: ['Date', 'From', 'To'],
      rows: [{ row: 2, cells: ['17.02.2010', 'LSZB', 'LSZS'] }],
    });
  });

  it('is not misled by decimal commas or commas in the text', () => {
    const table = readTable(
      '17.02.2010;LSZB;1,5;2,5;3,5\n18.02.2010;LSZS;1,5;"a, b, c, d";3,5',
    );
    expect(table.separator).toBe(';');
  });

  it('reads the separator line that Excel writes', () => {
    expect(readTable('\uFEFFsep=;\r\nDate;From\r\n1.2.2010;ZRH')).toMatchObject(
      {
        separator: ';',
        names: ['Date', 'From'],
        rows: [{ row: 2 }],
      },
    );
  });

  it('counts rows like a spreadsheet does', () => {
    const { rows } = readTable(
      'Date,Note\n2010-02-17,"Two\nlines"\n,\n\n2010-02-18,Last\n',
    );
    expect(rows).toEqual([
      { row: 2, cells: ['2010-02-17', 'Two\nlines'], shifted: false },
      { row: 5, cells: ['2010-02-18', 'Last'], shifted: false },
    ]);
  });

  it('reads quoted cells', () => {
    expect(cells('A,B\n"a ""b"", c",\n"","x"')).toEqual([
      ['a "b", c', ''],
      ['', 'x'],
    ]);
  });

  it('does not let a stray quote swallow the rows below it', () => {
    expect(cells('A,B\n"open,1\nnext,2\n"again,3\n5" gun,4')).toEqual([
      ['"open', '1'],
      ['next', '2'],
      ['"again', '3'],
      ['5" gun', '4'],
    ]);
  });

  it('keeps an empty last cell', () => {
    expect(cells('A,B\nx,')).toEqual([['x', '']]);
  });

  it('names the columns of a file without a header', () => {
    const content = '17.02.2010;LSZB;LSZS\n18.02.2010;LSZS;LSZB';
    expect(readTable(content)).toMatchObject({
      hasHeader: false,
      names: ['Column 1', 'Column 2', 'Column 3'],
      rows: [{ row: 1 }, { row: 2 }],
    });
    expect(readTable(content, { hasHeader: true })).toMatchObject({
      hasHeader: true,
      names: ['17.02.2010', 'LSZB', 'LSZS'],
      rows: [{ row: 2 }],
    });
  });

  it('keeps columns without a name', () => {
    expect(
      readTable('Date,From,\n2010-02-17,ZRH,x\n2010-02-18,ZRH,y').names,
    ).toEqual(['Date', 'From', 'Column 3']);
  });

  it('notices decimal commas that move the values of every row', () => {
    const { names, rows } = readTable(
      'Date,Night,Note\n2010-02-17,1,5,good\n2010-02-18,0,5,fine',
    );
    expect(names).toEqual(['Date', 'Night', 'Note']);
    expect(rows.every(({ shifted }) => shifted)).toBe(true);
  });

  it('notices a row with more cells than columns', () => {
    const shifted = (...lines: string[]) =>
      readTable(['Date,Note,Seat', ...lines].join('\n')).rows.map(
        (row) => row.shifted,
      );
    expect(
      shifted('2010-02-17,a,', '2010-02-18,Nice, sunny,', '2010-02-19,b'),
    ).toEqual([false, true, false]);
  });

  it('notices moved values in front of an empty last column', () => {
    const { rows } = readTable(
      'Date,From,To,Note\n2020-01-01,Paris, France,LHR,\n2020-01-02,Lyon, France,LHR,\n2020-01-03,ZRH,LHR,',
    );
    expect(rows.map(({ shifted }) => shifted)).toEqual([true, true, false]);
  });

  it('ignores a separator at the end of every row', () => {
    const table = readTable('Date,From,\n2010-02-17,ZRH,\n2010-02-18,ZRH,');
    expect(table.names).toEqual(['Date', 'From']);
    expect(table.rows.some(({ shifted }) => shifted)).toBe(false);
  });

  it('reads an empty file as no rows', () => {
    expect(readTable('')).toMatchObject({ names: [], rows: [] });
    expect(readTable('\n\n')).toMatchObject({ names: [], rows: [] });
  });
});
