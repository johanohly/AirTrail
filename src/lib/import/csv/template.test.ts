import { expect, it } from 'vitest';

import { ALTERNATIVE_COLUMNS, FLIGHT_COLUMNS } from './flight-columns';
import { matchColumns } from './match-columns';
import { readTable } from './read-table';
import { csvTemplate } from './template';

it.each(['en-US', 'de-DE'])(
  'is matched by itself once it is filled in (%s)',
  (locale) => {
    const fields = [
      { id: 1, key: 'night', label: 'Night, total' },
      { id: 2, key: 'sum', label: '=SUM' },
    ];
    const template = csvTemplate(fields, locale);
    const table = readTable(template);
    expect(table.separator).toBe(locale === 'de-DE' ? ';' : ',');

    const sample: Record<string, string> = {
      date: '17.2.2010',
      time: '07:10',
      duration: '1:33',
      place: 'ZRH',
      seatType: 'Window',
      text: 'x',
    };
    const columns = FLIGHT_COLUMNS.filter(
      ({ id }) => !ALTERNATIVE_COLUMNS.includes(id),
    );
    const row = [...columns.map(({ kind }) => sample[kind]), 'x', 'x'];
    const filled = readTable(template + row.join(table.separator));
    expect(matchColumns(filled, fields).map(({ target }) => target)).toEqual([
      ...columns.map(({ id }) => id),
      'custom:1',
      'custom:2',
    ]);
  },
);
