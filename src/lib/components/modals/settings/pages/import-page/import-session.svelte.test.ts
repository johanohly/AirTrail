import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { CreateFlight } from '#lib/db/types.ts';
import {
  createEmptyImportUnknowns,
  type PlatformOptions,
  type ProcessResult,
} from '#lib/import/model.ts';

const mocks = vi.hoisted(() => ({
  processFile: vi.fn(),
  createMany: vi.fn(),
  checkMany: vi.fn(),
  duplicateCount: vi.fn(),
  recognize: vi.fn(),
}));
vi.mock('$app/state', () => ({
  page: {
    data: {
      user: { id: 'me' },
      authorization: {
        isOwner: false,
        permissions: ['flight.read.own', 'flight.delete.own'],
      },
    },
  },
}));
vi.mock('svelte-sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));
vi.mock('#lib/import/index.ts', () => ({ processFile: mocks.processFile }));
vi.mock('#lib/trpc/index.ts', () => ({
  api: {
    flight: {
      createMany: { mutate: mocks.createMany },
      checkMany: { mutate: mocks.checkMany },
      duplicateCount: { query: mocks.duplicateCount },
    },
  },
}));
vi.mock('#lib/trpc/invalidation.ts', () => ({
  invalidateFlightData: async () => {},
}));
vi.mock('#lib/components/recap/home/save-confirmation.svelte.ts', () => ({
  notifySaved: async () => {},
  preloadStampCard: () => {},
}));

vi.mock('#lib/import/sources/recognize-source.ts', async (importOriginal) => {
  const original =
    await importOriginal<
      typeof import('#lib/import/sources/recognize-source.ts')
    >();
  mocks.recognize.mockImplementation(original.recognizeSource);
  return { recognizeSource: mocks.recognize };
});

const { ImportSession } = await import('./import-session.svelte');
const { keepRunningImport, newImport, takeRunningImport } =
  await import('./running-import.svelte');

const TRIP = 'BEGIN:VCALENDAR';
const BACKUP = '{"users":[],"flights":[]}';
const LOGBOOK = 'Date;From;To\n01.02.2020;EKCH;EGLL';
const file = (content: string, name = 'flights') => new File([content], name);
const thf = { id: 9, tz: 'Europe/Berlin' } as never;

/** Two flights, the second one from an airport that has to be chosen. */
const trip = (airports?: PlatformOptions['airportMapping']): ProcessResult => ({
  flights: [
    { date: '2024-01-01', from: { id: 1 }, to: { id: 2 } },
    { date: '2024-01-02', from: airports?.THF ?? null, to: { id: 2 } },
  ] as CreateFlight[],
  flightCodes: [{ from: 'CPH' }, { from: 'THF' }],
  unknowns: {
    ...createEmptyImportUnknowns(),
    airports: airports?.THF ? {} : { THF: [1] },
  },
  exportedUsers: [],
});
const backup = (users?: Record<string, string>): ProcessResult => ({
  ...trip(),
  flights: users ? trip().flights.slice(0, 1) : [],
  flightCodes: users ? [{}] : [],
  unknowns: createEmptyImportUnknowns(),
  exportedUsers: [
    {
      id: 'old',
      username: 'old',
      displayName: 'Old name',
      mappedUserId: users?.old ?? null,
    },
  ],
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  mocks.processFile.mockImplementation(
    async (_: string, source: string, options: PlatformOptions) =>
      source === 'airtrail'
        ? backup(options.userMapping)
        : trip(options.airportMapping),
  );
  const everyNew = async ({ flights }: { flights: object[] }) =>
    flights.map(() => 'new');
  mocks.createMany.mockImplementation(everyNew);
  mocks.checkMany.mockImplementation(async ({ flights }) =>
    (await everyNew({ flights })).map((outcome) => ({ outcome })),
  );
  mocks.duplicateCount.mockResolvedValue(3);
});

/** Waits until the files are read and compared again. */
const settle = (session: InstanceType<typeof ImportSession>) =>
  vi.waitFor(() => expect(session.isBusy).toBe(false));

it('reads and compares a file, and saves nothing by itself', async () => {
  const session = new ImportSession();
  await session.take([file(TRIP)]);
  expect(session.stage).toBe('review');
  expect(session.counts).toMatchObject({ new: 1, blocked: 1 });
  expect(mocks.createMany).not.toHaveBeenCalled();
});

it('imports what it can, and the rest after an answer, each flight once', async () => {
  const session = new ImportSession();
  await session.take([file(TRIP)]);
  await session.import();
  expect(session.isDone).toBe(true);
  expect(session.counts).toMatchObject({ added: 1, blocked: 1 });

  session.answer('airports', 'THF', thf);
  await settle(session);
  expect(session.counts).toMatchObject({ added: 1, new: 1, blocked: 0 });
  await session.import();
  expect(session.counts).toMatchObject({ added: 2, new: 0 });
  const sent = mocks.createMany.mock.calls.map(([{ flights }]) =>
    flights.map(({ date }: CreateFlight) => date),
  );
  expect(sent).toEqual([['2024-01-01'], ['2024-01-02']]);
  expect(session.duplicates).toBe(3);
});

it('can import when the comparison failed', async () => {
  mocks.checkMany.mockRejectedValue(new Error('No'));
  const session = new ImportSession();
  await session.take([file(TRIP)]);
  expect(session.fresh).toBe(1);
  await session.import();
  expect(session.counts.added).toBe(1);
});

it('stays open for another try when nothing could be saved', async () => {
  mocks.createMany.mockRejectedValue(
    new Error('fetch failed', { cause: new TypeError() }),
  );
  const session = new ImportSession();
  await session.take([file(TRIP)]);
  await session.import();
  expect(session.isDone).toBe(false);
  expect(session.fresh).toBe(1);
});

describe('choosing files', () => {
  it('stays on the start screen with a file it has no idea about', async () => {
    const session = new ImportSession();
    await session.take([file('Dear Anna')]);
    expect(session.stage).toBe('start');
    expect(session.files[0]?.problem).toContain("can't find flights");
    await session.take([file(TRIP)]);
    expect(session.files).toHaveLength(1);
    expect(session.stage).toBe('review');
  });

  it('asks for the columns of a spreadsheet, and goes back to the start', async () => {
    const session = new ImportSession();
    await session.take([file(LOGBOOK)]);
    expect(session.stage).toBe('columns');
    session.leaveColumns();
    expect(session.stage).toBe('start');
    expect(session.files).toEqual([]);
  });

  it('keeps the choice open when a file is not from the chosen app', async () => {
    const session = new ImportSession();
    await session.take([file(TRIP)]);
    mocks.processFile.mockRejectedValueOnce(new Error('Not a Flighty file'));
    await session.correct(session.files, 'flighty');
    expect(session.stage).toBe('review');
    expect(session.files[0]?.problem).toBe('Not a Flighty file');
    expect(session.merged.flights).toEqual([]);
    await session.correct(session.files, 'tripit');
    expect(session.merged.flights).toHaveLength(2);
  });

  it('puts the flights of several files in one list', async () => {
    const session = new ImportSession();
    await session.take([file(TRIP), file(TRIP)]);
    expect(session.counts).toMatchObject({ new: 2, blocked: 2 });
    expect(session.waitingAirports).toBe(1);
    session.remove([session.files[0]!]);
    await settle(session);
    expect(session.counts).toMatchObject({ new: 1, blocked: 1 });
  });
});

describe('a backup', () => {
  it('is read again after an answer about its custom fields', async () => {
    const lastOptions = () => mocks.processFile.mock.lastCall![2];
    const session = new ImportSession();
    await session.take([file(BACKUP)]);
    session.chooseOptions('flight:rules', { IFR: 'VFR' });
    await settle(session);
    expect(lastOptions().fieldChoices).toEqual({
      'flight:rules': { IFR: 'VFR' },
    });

    // The fields exist now, so the flights can have their values.
    const flights = [{ date: '2024-01-01', customFields: { rules: 'VFR' } }];
    mocks.processFile.mockResolvedValue({ ...backup(), flights });
    session.useNewFields();
    await settle(session);
    expect(session.merged.flights).toEqual(flights);
    expect(session.unanswered.flights).toEqual(flights);

    session.remove(session.files);
    expect(session.fieldChoices).toEqual({});
  });

  it('waits for the account of the user', async () => {
    const session = new ImportSession();
    await session.take([file(BACKUP)]);
    expect(session.stage).toBe('review');
    expect(session.unknownAccounts).toHaveLength(1);
    session.setUsers(session.files[0]!, { old: 'me' });
    await settle(session);
    expect(session.unknownAccounts).toEqual([]);
    expect(session.counts.new).toBe(1);
  });

  it('restores all users only while it is the only file', async () => {
    const session = new ImportSession();
    await session.take([file(BACKUP)]);
    session.setOptions({ restore: true });
    await settle(session);
    expect(session.unknownAccounts).toEqual([]);
    expect(mocks.processFile.mock.lastCall?.[2]).toMatchObject({
      importMode: 'restore',
    });
    await session.take([file(TRIP)]);
    expect(session.options.restore).toBe(false);
    expect(mocks.checkMany.mock.lastCall?.[0]).toMatchObject({
      mode: 'personal',
    });
  });

  it.each([
    [
      'the backup is removed',
      async (session: InstanceType<typeof ImportSession>) => {
        session.remove(session.files);
        await session.take([file(TRIP)]);
      },
    ],
    [
      'the file turns out to be something else',
      (session: InstanceType<typeof ImportSession>) =>
        session.correct(session.files, 'tripit'),
    ],
  ])('stops restoring all users when %s', async (_, change) => {
    const session = new ImportSession();
    await session.take([file(BACKUP)]);
    session.setOptions({ restore: true });
    await settle(session);
    await change(session);
    await settle(session);
    await session.import();
    for (const call of [mocks.checkMany, mocks.createMany])
      expect(call.mock.lastCall?.[0]).toMatchObject({ mode: 'personal' });
  });
});

describe('changes that cross each other', () => {
  /** Flights of the file are only the own ones when asked for. */
  const withFriends = () =>
    mocks.processFile.mockImplementation(
      async (_: string, _source: string, options: PlatformOptions) => {
        const all = trip({ THF: thf });
        const count = options.filterOwner ? 1 : 2;
        return {
          ...all,
          flights: all.flights.slice(0, count),
          flightCodes: all.flightCodes.slice(0, count),
        };
      },
    );

  it('keeps an option that another one overtakes', async () => {
    withFriends();
    const session = new ImportSession();
    await session.take([file(TRIP)]);
    session.setOptions({ ownerOnly: true });
    session.setOptions({ dedupe: false });
    await settle(session);
    expect(session.merged.flights).toHaveLength(1);
  });

  it('applies an option to a file that was still being read', async () => {
    withFriends();
    const session = new ImportSession();
    await session.take([file(TRIP)]);
    const adding = session.take([file(TRIP)]);
    session.setOptions({ ownerOnly: true });
    await adding;
    await settle(session);
    expect(session.merged.flights).toHaveLength(2);
  });

  it('keeps the files of the flights on the screen while one is read again', async () => {
    const session = new ImportSession();
    await session.take([file(TRIP, 'first'), file(TRIP, 'second')]);
    const correcting = session.correct([session.files[0]!], 'flighty');
    const { files, places } = session.merged;
    expect(files[places[0]!.file]?.name).toBe('first');
    expect(files[places[2]!.file]?.name).toBe('second');
    await correcting;
  });
});

describe('a file that cannot be read again', () => {
  it('imports nothing of it until a retry works', async () => {
    const session = new ImportSession();
    await session.take([file(TRIP)]);
    mocks.processFile.mockRejectedValueOnce(new Error('No connection'));
    session.setOptions({ airlineFromFlightNumber: false });
    await settle(session);
    expect(session.readProblem).toBe('No connection');
    expect(session.merged.flights).toEqual([]);
    await session.import();
    expect(mocks.createMany).not.toHaveBeenCalled();

    session.retry();
    await settle(session);
    expect(session.readProblem).toBeNull();
    expect(session.counts.new).toBe(1);
  });

  it('keeps what is saved when an answer cannot be used yet', async () => {
    const session = new ImportSession();
    await session.take([file(TRIP)]);
    await session.import();
    mocks.processFile.mockRejectedValueOnce(new Error('No connection'));
    session.answer('airports', 'THF', thf);
    await settle(session);
    expect(session.counts).toMatchObject({ added: 1, blocked: 1 });
    session.retry();
    await settle(session);
    expect(session.counts).toMatchObject({ added: 1, new: 1 });
  });
});

it('takes the flights of a spreadsheet once its columns are chosen', async () => {
  const session = new ImportSession();
  await session.take([file(LOGBOOK)]);
  const flights = { ...trip(), rowProblems: [], flightRows: [2, 3] };
  session.useColumns({} as never, flights);
  await settle(session);
  expect(session.stage).toBe('review');
  expect(session.counts).toMatchObject({ new: 1, blocked: 1 });
  expect(session.merged.places[1]).toEqual({ file: 0, row: 3 });
});

describe('restoring a backup of several people', () => {
  const PEOPLE = ['me', 'anna', 'bob'];
  /** As the importer matches them: all users by name only when restoring. */
  const people = (_: string, _source: string, options: PlatformOptions) => {
    const match = (name: string) => {
      if (options.userMapping) return options.userMapping[name] ?? null;
      const isRestoring = options.importMode === 'restore';
      return name === 'me' || (isRestoring && name === 'anna') ? name : null;
    };
    return {
      ...trip({ THF: thf }),
      exportedUsers: PEOPLE.map((name) => ({
        id: name,
        username: name,
        displayName: name,
        mappedUserId: match(name),
      })),
    };
  };
  const open = async () => {
    mocks.processFile.mockImplementation(async (...args: never[]) =>
      (people as (...args: never[]) => ProcessResult)(...args),
    );
    const session = new ImportSession();
    await session.take([file(BACKUP)]);
    return session;
  };
  const who = (session: InstanceType<typeof ImportSession>) =>
    session.files[0]!.result!.exportedUsers.map((account) =>
      session.files[0]!.userOf(account),
    );

  it('waits with choosing people until all of them are matched', async () => {
    const session = await open();
    session.setOptions({ restore: true });
    expect(session.canChooseUsers).toBe(false);
    session.setUser(session.files[0]!, 'bob', 'robert');
    await settle(session);
    expect(who(session)).toEqual(['me', 'anna', null]);

    session.setUser(session.files[0]!, 'bob', 'robert');
    await settle(session);
    expect(who(session)).toEqual(['me', 'anna', 'robert']);
  });

  it('keeps both of two quick choices', async () => {
    const session = await open();
    session.setOptions({ restore: true });
    await settle(session);
    session.setUser(session.files[0]!, 'bob', 'robert');
    session.setUser(session.files[0]!, 'anna', 'ann');
    await settle(session);
    expect(who(session)).toEqual(['me', 'ann', 'robert']);
  });
});

describe('closing Settings', () => {
  it('keeps an import that is running, and gives it back once', async () => {
    const session = newImport();
    await session.take([file(TRIP)]);
    const importing = session.import();
    keepRunningImport(session);
    await importing;
    const back = takeRunningImport();
    expect(back).toBe(session);
    expect(back!.counts.added).toBe(1);
    expect(takeRunningImport()).toBeNull();
  });

  it('forgets an import that was not started', async () => {
    const session = new ImportSession();
    await session.take([file(TRIP)]);
    keepRunningImport(session);
    expect(takeRunningImport()).toBeNull();
  });

  it('shows nobody the import of someone else', async () => {
    const session = new ImportSession();
    await session.take([file(TRIP)]);
    const importing = session.import();
    keepRunningImport(session);
    const { page } = await import('$app/state');
    const { user } = page.data;
    page.data.user = { ...user!, id: 'someone-else' };
    expect(takeRunningImport()).toBeNull();
    page.data.user = user;
    await importing;
  });
});

it('goes on after a file that nothing can make sense of', async () => {
  mocks.recognize.mockImplementationOnce(() => {
    throw new RangeError('Maximum call stack size exceeded');
  });
  const session = new ImportSession();
  await session.take([file('""""""')]);
  expect(session.isBusy).toBe(false);
  expect(session.files[0]?.problem).toBeTruthy();
  await session.take([file(TRIP)]);
  expect(session.counts.new).toBe(1);
});
