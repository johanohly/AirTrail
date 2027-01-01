import { describe, expect, it } from 'vitest';

import { generateCsv, parseCsvLine } from './csv';

const cells = (csv: string) => parseCsvLine(csv.split('\n')[1]!);

describe('generateCsv', () => {
  it('neutralizes cells that start like a formula', () => {
    const csv = generateCsv([
      { a: '=1+1', b: '+1', c: '-1', d: '@SUM(A1)', e: '\tx', f: '\rx' },
    ]);

    expect(cells(csv)).toEqual([
      "'=1+1",
      "'+1",
      "'-1",
      "'@SUM(A1)",
      "'\tx",
      "'\rx",
    ]);
  });

  it('keeps negative numbers numeric', () => {
    expect(generateCsv([{ distance: -12, note: null }])).toBe(
      '"distance","note"\n"-12",""',
    );
  });

  it('doubles embedded quotes', () => {
    const csv = generateCsv([{ note: 'a","=b' }]);

    expect(csv.split('\n')[1]).toBe('"a"",""=b"');
    expect(cells(csv)).toEqual(['a","=b']);
  });

  it('doubles quotes in object cells', () => {
    expect(generateCsv([{ tags: { name: 'x' } }]).split('\n')[1]).toBe(
      '"{""name"":""x""}"',
    );
  });
});

describe('parseCsvLine', () => {
  it('ends on a line without cells and on a quote that is never closed', () => {
    expect(parseCsvLine('')).toEqual(['']);
    expect(parseCsvLine('"Date')).toHaveLength(1);
  });
});
