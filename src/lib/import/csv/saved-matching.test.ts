import { beforeEach, describe, expect, it, vi } from 'vitest';

import { assignTarget, matchColumns } from './match-columns';
import type { CsvAnswers } from './read-flights';
import { readTable } from './read-table';
import { applySavedMatching, saveMatching } from './saved-matching';

const answers: CsvAnswers = {
  order: 'mdy',
  timesIn: 'utc',
  durationUnit: 'minutes',
  choices: { seatClass: { Eco: 'economy' } },
};
const night = { id: 7, key: 'night', label: 'Night' };
const FILE = 'Date;From;To;Night;Extra\n17.2.2010;ZRH;LHR;1:33;x';

const match = (content = FILE, fields = [] as (typeof night)[]) => {
  const table = readTable(content);
  return { table, columns: matchColumns(table, fields), fields };
};
const save = (
  { table, columns, fields }: ReturnType<typeof match>,
  userId = 'me',
) => saveMatching(userId, table, columns, fields, answers);
const apply = (
  { table, columns, fields }: ReturnType<typeof match>,
  userId = 'me',
) =>
  applySavedMatching(userId, table, columns, fields)?.columns.map(
    ({ target }) => target,
  );

beforeEach(() => {
  const stored = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
  });
});

describe('saved matching', () => {
  it('comes back for a file with the same column names', () => {
    const file = match();
    save({ ...file, columns: assignTarget(file.columns, 4, 'note') });

    expect(apply(match())).toEqual(['date', 'from', 'to', null, 'note']);
    const { table, columns } = match();
    expect(applySavedMatching('me', table, columns, [])?.answers).toEqual(
      answers,
    );
  });

  it('is kept per user and per set of names', () => {
    save(match());
    expect(apply(match(), 'someone-else')).toBeUndefined();
    expect(apply(match('Date;From\n17.2.2010;ZRH'))).toBeUndefined();
  });

  it.each([null, 'note'] as const)(
    'uses a custom field that was created after the column was %s',
    (target) => {
      const file = match();
      save({ ...file, columns: assignTarget(file.columns, 3, target) });
      expect(apply(match(FILE, [night]))?.[3]).toBe('custom:7');
    },
  );

  it('keeps a column out that was left out although its field existed', () => {
    const file = match(FILE, [night]);
    save({ ...file, columns: assignTarget(file.columns, 3, null) });
    expect(apply(match(FILE, [night]))?.[3]).toBeNull();
  });

  it('matches a column by itself that was empty the last time', () => {
    save(match('Date;From;To;Remarks\n17.2.2010;ZRH;LHR;'));
    expect(
      apply(match('Date;From;To;Remarks\n17.2.2010;ZRH;LHR;Nice'))?.[3],
    ).toBe('note');
  });

  it('forgets a custom field that was deleted', () => {
    save(match(FILE, [night]));
    expect(apply(match())?.[3]).toBeNull();
  });

  it('does not remember files without column names', () => {
    const file = match('17.2.2010;ZRH;LHR\n18.2.2010;LHR;ZRH');
    save(file);
    expect(apply(file)).toBeUndefined();
  });

  it('survives storage that is broken or unavailable', () => {
    localStorage.setItem('airtrail:csv-matching:me', '{"not":"a list"}');
    expect(apply(match())).toBeUndefined();
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    });
    expect(() => save(match())).not.toThrow();
    expect(apply(match())).toBeUndefined();
  });
});
