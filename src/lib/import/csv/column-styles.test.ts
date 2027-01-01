import { describe, expect, it } from 'vitest';

import { dateOrders } from './column-styles';
import { matchColumns } from './match-columns';
import type { CustomField } from './read-custom-values';
import { readTable } from './read-table';

const match = (content: string, fields: CustomField[] = []) =>
  matchColumns(readTable(content), fields);

describe('dateOrders', () => {
  const booked: CustomField[] = [
    {
      id: 1,
      key: 'booked',
      label: 'Booked',
      entityType: 'flight',
      fieldType: 'date',
      options: null,
      validationJson: null,
    },
  ];

  it('asks about dates that every row leaves open', () => {
    const columns = match('Date;From\n03/04/2010;ZRH\n05/06/2010;ZRH');
    expect(dateOrders(columns, [], null)).toEqual({
      orders: new Map([[0, null]]),
      question: { example: '03/04/2010', orders: ['dmy', 'mdy'] },
    });
    expect(dateOrders(columns, [], 'mdy').orders.get(0)).toBe('mdy');
  });

  it('lets another column of the file settle it', () => {
    const columns = match('Date;Booked\n03/04/2010;23/03/2010', booked);
    const { orders, question } = dateOrders(columns, booked, null);
    expect(question).toBeNull();
    expect([...orders.values()]).toEqual(['dmy', 'dmy']);
  });

  it('takes no hint from dates that read the same in any order', () => {
    for (const other of ['2010-03-23', '5/5/2010', '23 March 2010']) {
      const columns = match(`Date;Booked\n03/04/2010;${other}`, booked);
      expect(dateOrders(columns, booked, null).question).not.toBeNull();
    }
  });

  it('takes no hint from times with seconds', () => {
    const columns = match('Date;Dep time\n03/04/2010;09:25:00');
    expect(dateOrders(columns, [], null).question?.example).toBe('03/04/2010');
  });

  it('ignores an answer that does not fit the column', () => {
    const columns = match('Date;From\n03/04/2010;ZRH');
    expect(dateOrders(columns, [], 'ymd').orders.get(0)).toBeNull();
  });
});
