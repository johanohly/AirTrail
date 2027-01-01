import { beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { generateCsv, parseCsv, parseCsvLine } from './csv';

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

describe('parseCsv', () => {
  const schema = z.object({ id: z.string().regex(/^\d+$/), note: z.string() });
  const parse = (csv: string) => {
    const { rows, skipped } = parseCsv(csv, schema);
    return { ids: rows.map(({ id }) => id), skipped: skipped.length };
  };
  beforeEach(() => void vi.spyOn(console, 'warn').mockImplementation(() => {}));

  it('reads quoted cells, also over several lines', () => {
    const csv = 'id,note\r\n1,"a ""b"", c\n\nd"\r\n\r\n2,e\r\n';
    expect(parseCsv(csv, schema).rows).toEqual([
      { id: '1', note: 'a "b", c\n\nd' },
      { id: '2', note: 'e' },
    ]);
  });

  it('keeps values that an app wrote past its own columns', () => {
    expect(parse('id,note\n1,a,b')).toEqual({ ids: ['1'], skipped: 0 });
  });

  it('names a row whose values a stray quote has moved', () => {
    expect(parse('id,note\n1,""a, b"\n2,c')).toEqual({
      ids: ['2'],
      skipped: 1,
    });
  });

  it('loses no other row to a quote too many or too few, wherever it is', () => {
    const lines = Array.from({ length: 12 }, (_, i) =>
      i % 3 ? `"${i}","note, ${i}"` : `${i},`,
    );
    const csv = ['id,note', ...lines].join('\n');
    const start = csv.indexOf('\n') + 1;
    for (let at = start; at <= csv.length; at++) {
      const damaged = [csv.slice(0, at) + '"' + csv.slice(at)];
      if (csv[at] === '"') damaged.push(csv.slice(0, at) + csv.slice(at + 1));
      const hit = csv.slice(start, at).split('\n').length - 1;
      for (const text of damaged) {
        const { ids, skipped } = parse(text);
        for (const id of lines.keys())
          if (id !== hit) expect(ids, text).toContain(String(id));
        expect(ids.length + skipped, text).toBe(lines.length);
      }
    }
  });
});
