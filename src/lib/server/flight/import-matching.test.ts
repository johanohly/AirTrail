import { describe, expect, it } from 'vitest';

import type { Permission } from '#lib/authorization/permissions.ts';
import type { CreateFlight, Flight } from '#lib/db/types.ts';
import type { AuthorizationContext } from '#lib/server/authorization/context.ts';

import {
  dropRepeatedFlights,
  getMissingFlightReferenceUpdate,
  getMissingImportPassengers,
  matchImportedFlights,
  validateFlightImportPermissions,
} from './import-matching';

const authorization = (
  permissions: Permission[],
  isOwner = false,
): AuthorizationContext => ({
  userId: 'current-user',
  isOwner,
  roleId: isOwner ? null : 'role-user',
  roleName: isOwner ? null : 'User',
  roleAssignmentSource: 'local',
  permissions: new Set(permissions),
});

const user = authorization(['flight.import.own']);

const flightWithSeats = (
  passengers: CreateFlight['passengers'],
): CreateFlight => ({ passengers }) as CreateFlight;

const guestSeat = (
  guestName: string,
  seatNumber: string | null = null,
): CreateFlight['passengers'][number] => ({
  userId: null,
  guestName,
  seat: null,
  seatNumber,
  seatClass: null,
  flightReason: null,
});

const userSeat = (userId: string): CreateFlight['passengers'][number] => ({
  ...guestSeat(''),
  userId,
  guestName: null,
});

describe('getMissingImportPassengers', () => {
  it('preserves same-name guests with different seat details', () => {
    const incoming = [
      guestSeat('Guest Passenger', '12A'),
      guestSeat('Guest Passenger', '12B'),
    ];

    expect(getMissingImportPassengers([], incoming)).toEqual(incoming);
  });

  it('only skips the guest seat already on the flight', () => {
    const existing = [guestSeat('Guest Passenger', '12A')];
    const missing = getMissingImportPassengers(existing, [
      ...existing,
      guestSeat('Guest Passenger', '12B'),
    ]);

    expect(missing).toEqual([guestSeat('Guest Passenger', '12B')]);
  });

  it('preserves the number of identical guest rows', () => {
    const guest = guestSeat('Guest Passenger', '12A');

    expect(getMissingImportPassengers([guest], [guest, guest])).toEqual([
      guest,
    ]);
    expect(getMissingImportPassengers([guest, guest], [guest, guest])).toEqual(
      [],
    );
  });

  it('deduplicates repeated passengers for the same local user', () => {
    const userSeat = {
      ...guestSeat('Ignored'),
      userId: 'local-user',
      guestName: null,
    };

    expect(getMissingImportPassengers([], [userSeat, userSeat])).toEqual([
      userSeat,
    ]);
  });
});

describe('matchImportedFlights', () => {
  const trip = (user: string, details: object = {}) =>
    ({
      date: '1998-01-01',
      datePrecision: 'year',
      from: { id: 1 },
      to: { id: 2 },
      note: null,
      passengers: [{ ...guestSeat('Ignored'), userId: user, guestName: null }],
      ...details,
    }) as unknown as Flight & CreateFlight;
  const match = (
    incoming: (Flight & CreateFlight)[],
    stored: (Flight & CreateFlight)[],
  ) => {
    const matches = matchImportedFlights(incoming, stored);
    return incoming.map((flight) => {
      const found = matches.get(flight);
      return found ? stored.indexOf(found) : null;
    });
  };

  it('keeps look-alike flights in the file apart', () => {
    const file = [
      trip('me', { note: 'spring' }),
      trip('me', { note: 'autumn' }),
    ];
    expect(match(file, [])).toEqual([null, null]);
    expect(match(file, [trip('me', { note: 'autumn' })])).toEqual([null, 0]);
    expect(match(file, [trip('me', { note: 'edited' })])).toEqual([0, null]);
  });

  it('matches a flight known only by its year after it was edited', () => {
    const edited = trip('me', { departure: '1998-01-01T00:00:00.000Z' });
    expect(match([trip('me')], [edited])).toEqual([0]);
  });

  it('matches every flight when the same file is imported again', () => {
    const file = [
      trip('me', { note: 'spring' }),
      trip('me', { note: 'autumn' }),
    ];
    expect(match(file, [file[1]!, file[0]!])).toEqual([1, 0]);
    expect(match([trip('me'), trip('me')], [trip('me'), trip('me')])).toEqual([
      0, 1,
    ]);
  });

  it('keeps flights that two users logged separately', () => {
    const file = [trip('alice'), trip('bobby')];
    expect(match(file, [])).toEqual([null, null]);
    expect(match(file, [trip('bobby'), trip('alice')])).toEqual([1, 0]);
  });

  it('matches two users to the one flight they share', () => {
    const shared = trip('alice', {
      passengers: [trip('alice'), trip('bobby')].flatMap((f) => f.passengers),
    });
    expect(match([trip('alice'), trip('bobby')], [shared])).toEqual([0, 0]);
  });

  it('compares times by the moment, not by how they are written', () => {
    const at = (departure: string) =>
      trip('me', { datePrecision: 'day', departure });
    const stored = [at('2024-03-05T10:00:00.000+00:00')];
    expect(match([at('2024-03-05T10:00:00.000Z')], stored)).toEqual([0]);
    expect(match([at('2024-03-05T11:00:00.000Z')], stored)).toEqual([null]);
  });
});

describe('dropRepeatedFlights', () => {
  const row = (details: object = {}) =>
    ({
      date: '2024-03-05',
      datePrecision: 'day',
      from: { id: 1 },
      to: { id: 2 },
      flightNumber: 'AT100',
      passengers: [{ userId: 'me', guestName: null }],
      ...details,
    }) as unknown as CreateFlight;

  it('drops a second row of the same flight', () => {
    const noNumber = { flightNumber: null, departure: '2024-03-05T10:00:00Z' };
    expect(dropRepeatedFlights([row(), row({ note: 'x' })])).toHaveLength(1);
    expect(dropRepeatedFlights([row(noNumber), row(noNumber)])).toHaveLength(1);
  });

  it('ignores the order of the passengers', () => {
    const me = { userId: 'me', guestName: null };
    // Two names that a locale comparison calls equal.
    const guests = ['a', 'a\u200b'].map((guestName) => ({
      userId: null,
      guestName,
    }));
    const rows = [
      row({ passengers: [me, ...guests] }),
      row({ passengers: [...guests.toReversed(), me] }),
    ];
    expect(dropRepeatedFlights(rows)).toHaveLength(1);
  });

  it('keeps rows that can be different flights', () => {
    const rows = [
      [row({ flightNumber: null }), row({ flightNumber: null })],
      [row({ datePrecision: 'year' }), row({ datePrecision: 'year' })],
      [row(), row({ flightNumber: 'AT200' })],
      [row(), row({ passengers: [{ userId: 'bobby', guestName: null }] })],
    ];
    for (const pair of rows) expect(dropRepeatedFlights(pair)).toEqual(pair);
  });
});

describe('getMissingFlightReferenceUpdate', () => {
  it('fills missing airline and aircraft references', () => {
    expect(
      getMissingFlightReferenceUpdate(
        { airline: null, aircraft: null },
        { airline: { id: 12 }, aircraft: { id: 34 } },
      ),
    ).toEqual({ airlineId: 12, aircraftId: 34 });
  });

  it('does not replace existing references', () => {
    expect(
      getMissingFlightReferenceUpdate(
        {
          airline: { id: 1 },
          aircraft: { id: 2 },
        } as Parameters<typeof getMissingFlightReferenceUpdate>[0],
        { airline: { id: 12 }, aircraft: { id: 34 } },
      ),
    ).toBeNull();
  });

  it('ignores unresolved incoming references', () => {
    expect(
      getMissingFlightReferenceUpdate(
        { airline: null, aircraft: null },
        { airline: null, aircraft: null },
      ),
    ).toBeNull();
  });
});

describe('validateFlightImportPermissions', () => {
  it('allows personal imports owned by the importing user', () => {
    const error = validateFlightImportPermissions(
      user,
      [flightWithSeats([userSeat(user.userId), guestSeat('Guest Passenger')])],
      'personal',
    );

    expect(error).toBeNull();
  });

  it('rejects personal imports that assign another local user', () => {
    const error = validateFlightImportPermissions(
      user,
      [flightWithSeats([userSeat(user.userId), userSeat('other-user')])],
      'personal',
    );

    expect(error).toBe('Flight 1 assigns another user as a passenger');
  });

  it('requires the importing user on every personal flight', () => {
    const error = validateFlightImportPermissions(
      user,
      [flightWithSeats([guestSeat('Guest Passenger')])],
      'personal',
    );

    expect(error).toBe('Flight 1 must include the importing user');
  });

  it('reserves restore mode for admins and owners', () => {
    const flight = flightWithSeats([userSeat('other-user')]);

    expect(validateFlightImportPermissions(user, [flight], 'restore')).toBe(
      'You cannot restore flights for other users',
    );
    expect(
      validateFlightImportPermissions(
        authorization(['flight.import.any']),
        [flight],
        'restore',
      ),
    ).toBeNull();
    expect(
      validateFlightImportPermissions(
        authorization([], true),
        [flight],
        'restore',
      ),
    ).toBeNull();
  });
});
