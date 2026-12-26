import { TRPCError } from '@trpc/server';
import type { Insertable } from 'kysely';
import { z } from 'zod';

import { db } from '#lib/db/index.ts';
import { canShareOwnFlights } from '#lib/server/authorization/flight.ts';
import { loadAuthorizationContext } from '#lib/server/authorization/context.ts';
import { listFlightBaseQuery } from '#lib/db/queries.ts';
import type { public_share } from '#lib/db/schema.d.ts';
import type {
  Airport,
  Aircraft,
  Airline,
  DatabaseConnection,
  Flight,
  FlightDatePrecision,
  FlightPassenger,
  PublicShare,
} from '#lib/db/types.ts';
import { generateRandomString } from '#lib/server/utils/random.ts';
import { reduceFlightTrackForMap } from '#lib/track/render.ts';
import {
  flightTrackPayloadSchema,
  toFlightTrackInput,
  type FlightTrackInput,
} from '#lib/track/schema.ts';
import { orderNewestFirst } from '#lib/flight/order.ts';
import { isCompletedFlight } from '#lib/flight/timeline.ts';
import type { ErrorActionResult } from '#lib/utils/forms.ts';
import type { shareSchema } from '#lib/zod/share.ts';

type SharedPassenger = Pick<
  FlightPassenger,
  'seat' | 'seatClass' | 'seatNumber'
> & {
  user: Pick<NonNullable<FlightPassenger['user']>, 'displayName'> | null;
};

// Use complete objects instead of individual field properties
interface SanitizedFlight {
  id: number;
  from: Airport;
  to: Airport;
  duration: number | null;
  manualDistance: number | null;
  trackDistance: number | null;
  aircraftReg: string | null;
  passengers: SharedPassenger[];
  /** Null when the share hides them, like every time below. */
  date: string | null;
  datePrecision: FlightDatePrecision;
  departure: string | null;
  arrival: string | null;
  departureScheduled: string | null;
  arrivalScheduled: string | null;
  takeoffScheduled: string | null;
  takeoffActual: string | null;
  landingScheduled: string | null;
  landingActual: string | null;
  // Conditionally included fields based on privacy settings
  flightNumber?: string | null;
  airline?: Airline | null;
  aircraft?: Aircraft | null;
  track?: FlightTrackInput;
}

/**
 * Delete all expired shares from the database (global cleanup)
 */
export async function deleteExpiredShares() {
  const result = await db
    .deleteFrom('publicShare')
    .where('expiresAt', '<', new Date())
    .where('expiresAt', 'is not', null)
    .execute();

  return result.reduce((total, r) => total + Number(r.numDeletedRows), 0);
}

/**
 * List all shares for a user, removing expired ones
 */
export async function listUserShares(userId: string) {
  // Delete expired shares first
  await deleteExpiredShares();

  // Return active shares
  return await db
    .selectFrom('publicShare')
    .selectAll()
    .where('userId', '=', userId)
    .orderBy('createdAt', 'desc')
    .execute();
}

type ShareValues = Omit<
  Insertable<public_share>,
  'id' | 'userId' | 'createdAt'
>;

export class ShareSlugTakenError extends Error {
  constructor() {
    super('Share URL already exists. Please choose a different one.');
    this.name = 'ShareSlugTakenError';
  }
}

export class ShareRangeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ShareRangeError';
  }
}

const assertSlugAvailable = async (
  connection: DatabaseConnection,
  slug: string,
  exceptId?: number,
) => {
  let query = connection
    .selectFrom('publicShare')
    .select('id')
    .where('slug', '=', slug);
  if (exceptId !== undefined) query = query.where('id', '!=', exceptId);
  if (await query.executeTakeFirst()) throw new ShareSlugTakenError();
};

/** Every time is a full timestamp, so it would reveal a hidden date. */
const sharesTimes = (share: PublicShare) => share.showTimes && share.showDates;

/*
 * Tracks need the map, and times need the dates. Turning off the map or the
 * dates turns these off too, as in the form, so that turning them on again
 * doesn't reveal more than before.
 */
const withDependentSettings = <T extends Partial<ShareValues>>(
  values: T,
  current?: Pick<PublicShare, 'showMap' | 'showDates'>,
): T => {
  const showMap = values.showMap ?? current?.showMap;
  const showDates = values.showDates ?? current?.showDates;
  return {
    ...values,
    ...(showMap === false && { showTracks: false }),
    ...(showDates === false && { showTimes: false }),
  };
};

/*
 * Dates only apply to the custom range. Clients written before the selection
 * existed send dates without one, and those still mean a custom range rather
 * than silently widening the share to every flight.
 */
const withFlightSelection = <
  T extends Partial<
    Pick<ShareValues, 'flightSelection' | 'dateFrom' | 'dateTo'>
  >,
>(
  values: T,
): T => {
  const flightSelection =
    values.flightSelection ??
    (values.dateFrom || values.dateTo ? 'custom' : undefined);
  if (!flightSelection) return values;
  return flightSelection === 'custom'
    ? { ...values, flightSelection }
    : { ...values, flightSelection, dateFrom: null, dateTo: null };
};

/** Inserts a share, generating a slug when none is given. */
export const insertShare = async (
  userId: string,
  {
    slug: requestedSlug,
    ...values
  }: Omit<ShareValues, 'slug'> & { slug?: string },
) => {
  const slug = requestedSlug || generateRandomString(12);
  await assertSlugAvailable(db, slug);
  return db
    .insertInto('publicShare')
    .values({
      ...withFlightSelection(withDependentSettings(values)),
      slug,
      userId,
    })
    .returningAll()
    .executeTakeFirstOrThrow();
};

type ShareRange = Pick<PublicShare, 'flightSelection' | 'dateFrom' | 'dateTo'>;

const showsEveryFlight = ({ flightSelection, dateFrom, dateTo }: ShareRange) =>
  flightSelection === 'all' ||
  (flightSelection === 'custom' && !dateFrom && !dateTo);

/*
 * A custom range without dates is every flight. A client that leaves dates out
 * or sends them as null rarely means that, so it has to ask for `all` instead
 * of opening a public link by accident.
 */
const assertRange = (current: ShareRange, patch: Partial<ShareRange>) => {
  const next = {
    flightSelection: patch.flightSelection ?? current.flightSelection,
    dateFrom: patch.dateFrom === undefined ? current.dateFrom : patch.dateFrom,
    dateTo: patch.dateTo === undefined ? current.dateTo : patch.dateTo,
  };
  if (next.flightSelection !== 'custom') return;
  if (showsEveryFlight(next) && !showsEveryFlight(current))
    throw new ShareRangeError(
      'A custom range needs dateFrom or dateTo. Use flightSelection all to share every flight',
    );
  if (
    (patch.dateFrom || patch.dateTo) &&
    next.dateFrom &&
    next.dateTo &&
    next.dateFrom > next.dateTo
  )
    throw new ShareRangeError('dateFrom must not be after dateTo');
};

/**
 * Applies `patch` to one of the user's shares; undefined when it is not theirs.
 * `checkRange` refuses a patch that leaves a custom range open or backwards.
 */
export const patchShare = (
  userId: string,
  id: number,
  patch: Partial<ShareValues>,
  { checkRange = false } = {},
) =>
  db.transaction().execute(async (trx) => {
    const current = await trx
      .selectFrom('publicShare')
      .selectAll()
      .where('id', '=', id)
      .where('userId', '=', userId)
      .forUpdate()
      .executeTakeFirst();
    if (!current) return undefined;
    const values = withFlightSelection(withDependentSettings(patch, current));
    if (Object.values(values).every((value) => value === undefined))
      return current;
    if (checkRange) assertRange(current, values);
    if (patch.slug) await assertSlugAvailable(trx, patch.slug, id);
    return trx
      .updateTable('publicShare')
      .set(values)
      .where('id', '=', id)
      .where('userId', '=', userId)
      .returningAll()
      .executeTakeFirst();
  });

/**
 * Delete a share
 */
export async function deleteShare(userId: string, shareId: number) {
  const result = await db
    .deleteFrom('publicShare')
    .where('id', '=', shareId)
    .where('userId', '=', userId)
    .executeTakeFirst();

  return result.numDeletedRows > 0;
}

/**
 * Get public share data for viewing
 */
export async function getPublicShareData(slug: string) {
  const share = await db
    .selectFrom('publicShare')
    .selectAll()
    .where('slug', '=', slug)
    .where((eb) =>
      eb.or([eb('expiresAt', 'is', null), eb('expiresAt', '>', new Date())]),
    )
    .executeTakeFirst();

  if (!share) {
    throw new TRPCError({
      code: 'NOT_FOUND',
      message: 'Share not found or expired',
    });
  }

  const authorization = await loadAuthorizationContext(share.userId);
  if (!authorization || !canShareOwnFlights(authorization)) {
    throw new TRPCError({
      code: 'NOT_FOUND',
      message: 'Share not found or expired',
    });
  }

  const [flights, owner] = await Promise.all([
    getFilteredFlightsForShare(share),
    db
      .selectFrom('user')
      .select('distanceUnit')
      .where('id', '=', share.userId)
      .executeTakeFirst(),
  ]);

  const flightIds = flights.map((flight) => flight.id);
  const showTracks = share.showMap && share.showTracks;
  const trackRows =
    showTracks && flightIds.length > 0
      ? await db
          .selectFrom('flightTrack')
          .select(['flightId', 'track', 'sourceFormat'])
          .where('flightId', 'in', flightIds)
          .execute()
      : [];
  const tracksByFlight = new Map<number, FlightTrackInput>(
    trackRows.map((row) => {
      const track = flightTrackPayloadSchema.parse(row.track);
      const renderTrack = reduceFlightTrackForMap(track);
      return [
        row.flightId,
        toFlightTrackInput(
          {
            ...renderTrack,
            sourceFormat: row.sourceFormat,
          },
          { includeTimes: sharesTimes(share) },
        ),
      ];
    }),
  );

  return {
    settings: {
      showMap: share.showMap,
      showStats: share.showStats,
      showFlightList: share.showFlightList,
      showTracks,
    },
    ownerPreferences: { distanceUnit: owner?.distanceUnit },
    flights: sanitizeFlightData(flights, share, tracksByFlight),
  };
}

/*
 * Past and upcoming are decided per request, so a flight moves between them on
 * its own. A custom range compares raw dates and may include future flights.
 */
async function getFilteredFlightsForShare(share: PublicShare) {
  let query = listFlightBaseQuery(db, share.userId);

  if (share.flightSelection === 'custom') {
    if (share.dateFrom) {
      query = query.where('flight.date', '>=', share.dateFrom);
    }
    if (share.dateTo) {
      query = query.where('flight.date', '<=', share.dateTo);
    }
  }

  const flights = (await query.execute()) as Flight[];
  const now = new Date();
  if (share.flightSelection === 'past')
    return flights.filter((flight) => isCompletedFlight(flight, now));
  if (share.flightSelection === 'upcoming')
    return flights.filter((flight) => !isCompletedFlight(flight, now));
  return flights;
}

/** Applied before ordering, so a share's numbers can't give away hidden times. */
const withoutHiddenTimes = (flight: Flight, share: PublicShare): Flight => ({
  ...flight,
  ...(!share.showDates && { date: '', datePrecision: 'day' as const }),
  ...(!sharesTimes(share) && {
    departure: null,
    arrival: null,
    departureScheduled: null,
    arrivalScheduled: null,
    takeoffScheduled: null,
    takeoffActual: null,
    landingScheduled: null,
    landingActual: null,
  }),
});

/**
 * Sanitize flight data based on privacy settings
 * Sends complete objects to frontend instead of individual field properties
 */
export function sanitizeFlightData(
  flights: Awaited<ReturnType<typeof getFilteredFlightsForShare>>,
  share: PublicShare,
  tracksByFlight = new Map<number, FlightTrackInput>(),
): SanitizedFlight[] {
  // Database ids would tell visitors how many flights the instance has, and sort
  // keys are derived from them, so a share numbers its flights from the oldest.
  // Numbering in the app's own order keeps ties where the owner put them.
  const oldestFirst = orderNewestFirst(
    flights.map((flight) => withoutHiddenTimes(flight, share)),
    (flight) => flight,
  ).reverse();

  return oldestFirst.map((flight, index) => {
    const userPassengers = flight.passengers
      .filter((passenger) => passenger.userId === share.userId)
      .map((passenger): SharedPassenger => ({
        user: passenger.user
          ? { displayName: passenger.user.displayName }
          : null,
        seat: share.showSeat ? passenger.seat : null,
        seatClass: share.showSeat ? passenger.seatClass : null,
        seatNumber: share.showSeat ? passenger.seatNumber : null,
      }));

    const sanitized: SanitizedFlight = {
      id: index + 1,
      from: flight.from!, // Always include complete from airport
      to: flight.to!, // Always include complete to airport
      duration: flight.duration,
      manualDistance: flight.manualDistance,
      trackDistance:
        share.showMap && share.showTracks ? flight.trackDistance : null,
      aircraftReg: share.showAircraft ? flight.aircraftReg : null,
      passengers: userPassengers,
      date: flight.date || null,
      datePrecision: flight.datePrecision,
      departure: flight.departure,
      arrival: flight.arrival,
      departureScheduled: flight.departureScheduled,
      arrivalScheduled: flight.arrivalScheduled,
      takeoffScheduled: flight.takeoffScheduled,
      takeoffActual: flight.takeoffActual,
      landingScheduled: flight.landingScheduled,
      landingActual: flight.landingActual,
    };

    // Apply privacy settings for conditional fields
    if (share.showFlightNumbers) {
      sanitized.flightNumber = flight.flightNumber;
    }

    if (share.showAirlines && flight.airline) {
      sanitized.airline = flight.airline;
    }

    if (share.showAircraft && flight.aircraft) {
      sanitized.aircraft = flight.aircraft;
    }

    const track = tracksByFlight.get(flight.id);
    if (track) sanitized.track = track;
    return sanitized;
  });
}

/**
 * Validate and save share from form data
 */
export async function validateAndSaveShare(
  userId: string,
  shareData: z.infer<typeof shareSchema>,
): Promise<ErrorActionResult> {
  // Process expiry date based on expiry option
  let expiresAt: Date | null = null;
  if (shareData.expiryOption !== 'never') {
    const now = new Date();
    switch (shareData.expiryOption) {
      case '1day':
        expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000);
        break;
      case '1week':
        expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
        break;
      case '1month':
        expiresAt = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
        break;
      case '3months':
        expiresAt = new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000);
        break;
      case 'custom':
        if (!shareData.customExpiresAt)
          return {
            success: false,
            type: 'path',
            path: 'expiresAt',
            message: 'Select an expiry date',
          };
        expiresAt = shareData.customExpiresAt;
        break;
    }
  }

  const values = {
    slug: shareData.slug,
    expiresAt,
    flightSelection: shareData.flightSelection,
    dateFrom: shareData.dateFrom || null,
    dateTo: shareData.dateTo || null,
    showMap: shareData.showMap,
    showStats: shareData.showStats,
    showFlightList: shareData.showFlightList,
    showFlightNumbers: shareData.showFlightNumbers,
    showAirlines: shareData.showAirlines,
    showAircraft: shareData.showAircraft,
    showTimes: shareData.showTimes,
    showTracks: shareData.showTracks,
    showDates: shareData.showDates,
    showSeat: shareData.showSeat,
  };
  const updating = Boolean(shareData.id);

  try {
    if (!shareData.id) await insertShare(userId, values);
    else if (!(await patchShare(userId, shareData.id, values)))
      return { success: false, type: 'error', message: 'Share not found' };
  } catch (error) {
    if (error instanceof ShareSlugTakenError)
      return { success: false, type: 'error', message: error.message };
    console.error('Error saving share:', error);
    return {
      success: false,
      type: 'error',
      message: updating ? 'Failed to update share' : 'Failed to create share',
    };
  }
  return {
    success: true,
    message: updating
      ? 'Share updated successfully'
      : 'Share created successfully',
  };
}
