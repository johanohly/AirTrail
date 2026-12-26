import { z } from 'zod';
import {
  FlightDatePrecisions,
  SeatClasses,
  SeatTypes,
  ShareFlightSelections,
  VisitedCountryStatus,
} from '#lib/db/types.ts';
import {
  AIRPORT_DETAIL_NAMES,
  FLIGHT_TIME_NAMES,
  mapNames,
  MAX_FLIGHT_TEXT_LENGTH,
  MAX_GUEST_NAME_LENGTH,
  MAX_NOTE_LENGTH,
  MAX_SEAT_NUMBER_LENGTH,
} from '#lib/flight/fields.ts';
import { flightTrackInputSchema } from '#lib/track/schema.ts';
import { isKnownCountryCode } from '#lib/utils/data/countries.ts';
import { MAX_MANUAL_DISTANCE_KM } from '#lib/flight/distance.ts';
import { flightReasonSchema } from '#lib/flight/reasons.ts';

const nullableText = z
  .string()
  .max(MAX_FLIGHT_TEXT_LENGTH)
  .nullable()
  .optional()
  .default(null);
const nullableDateTime = z
  .string()
  .datetime({ offset: true })
  .nullable()
  .optional()
  .default(null);

export const passengerInputSchema = z
  .object({
    id: z.number().int().positive().optional(),
    userId: z.string().min(1).nullable().default(null),
    guestName: z
      .string()
      .trim()
      .min(1)
      .max(MAX_GUEST_NAME_LENGTH)
      .nullable()
      .default(null),
    seat: z.enum(SeatTypes).nullable().default(null),
    seatNumber: z.string().max(MAX_SEAT_NUMBER_LENGTH).nullable().default(null),
    seatClass: z.enum(SeatClasses).nullable().default(null),
    flightReason: flightReasonSchema.default(null),
    customFields: z.record(z.string(), z.unknown()).optional(),
  })
  .refine(
    (value) => Boolean(value.userId) !== Boolean(value.guestName),
    'Exactly one of userId and guestName is required',
  );

export const flightInputSchema = z.object({
  date: z.string().date(),
  datePrecision: z.enum(FlightDatePrecisions).default('day'),
  ...mapNames(FLIGHT_TIME_NAMES, () => nullableDateTime),
  duration: z.number().int().nonnegative().nullable().optional().default(null),
  manualDistanceKm: z
    .number()
    .positive()
    .max(MAX_MANUAL_DISTANCE_KM)
    .nullable()
    .optional(),
  ...mapNames(AIRPORT_DETAIL_NAMES, () => nullableText),
  flightNumber: nullableText,
  aircraftReg: nullableText,
  note: z.string().max(MAX_NOTE_LENGTH).nullable().optional().default(null),
  fromId: z.number().int().positive(),
  toId: z.number().int().positive(),
  aircraftId: z.number().int().positive().nullable().optional().default(null),
  airlineId: z.number().int().positive().nullable().optional().default(null),
  passengers: z.array(passengerInputSchema).min(1),
  track: flightTrackInputSchema.nullable().optional(),
  customFields: z.record(z.string(), z.unknown()).optional().default({}),
});

export const visitedCountryInputSchema = z.object({
  code: z
    .string()
    .length(2)
    .transform((value) => value.toUpperCase())
    .refine(isKnownCountryCode, 'Unknown country code'),
  status: z.enum(VisitedCountryStatus),
  note: z.string().max(1000).nullable().optional().default(null),
});

/*
 * For creating and updating a share. A new share gets its defaults from the
 * database columns, because a `.default()` here would also reset the field on
 * every update that leaves it out.
 */
export const shareInputSchema = z.object({
  slug: z
    .string()
    .trim()
    .min(1)
    .max(50)
    .regex(/^[a-zA-Z0-9_-]+$/)
    .nullable()
    .optional(),
  expiresAt: z.string().datetime({ offset: true }).nullable().optional(),
  showMap: z.boolean().optional(),
  showStats: z.boolean().optional(),
  showFlightList: z.boolean().optional(),
  flightSelection: z.enum(ShareFlightSelections).optional(),
  dateFrom: z.string().date().nullable().optional(),
  dateTo: z.string().date().nullable().optional(),
  showFlightNumbers: z.boolean().optional(),
  showAirlines: z.boolean().optional(),
  showAircraft: z.boolean().optional(),
  showTimes: z.boolean().optional(),
  showTracks: z.boolean().optional(),
  showDates: z.boolean().optional(),
  showSeat: z.boolean().optional(),
});
