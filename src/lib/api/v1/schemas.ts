import { z } from 'zod';
import {
  FlightDatePrecisions,
  SeatClasses,
  SeatTypes,
  ShareFlightSelections,
  VisitedCountryStatus,
} from '#lib/db/types.ts';
import {
  MAX_FLIGHT_TEXT_LENGTH,
  MAX_GUEST_NAME_LENGTH,
  MAX_NOTE_LENGTH,
  MAX_SEAT_NUMBER_LENGTH,
} from '#lib/flight/fields.ts';
import { flightTrackInputSchema } from '#lib/track/schema.ts';
import { isKnownCountryCode } from '#lib/utils/data/countries.ts';
import { MAX_MANUAL_DISTANCE_KM } from '#lib/utils/flight-distance.ts';
import { flightReasonSchema } from '#lib/utils/flight-reasons.ts';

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
  departure: nullableDateTime,
  arrival: nullableDateTime,
  departureScheduled: nullableDateTime,
  arrivalScheduled: nullableDateTime,
  takeoffScheduled: nullableDateTime,
  takeoffActual: nullableDateTime,
  landingScheduled: nullableDateTime,
  landingActual: nullableDateTime,
  duration: z.number().int().nonnegative().nullable().optional().default(null),
  manualDistanceKm: z
    .number()
    .positive()
    .max(MAX_MANUAL_DISTANCE_KM)
    .nullable()
    .optional(),
  departureTerminal: nullableText,
  departureGate: nullableText,
  arrivalTerminal: nullableText,
  arrivalGate: nullableText,
  departureRunway: nullableText,
  arrivalRunway: nullableText,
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

export const shareInputSchema = z.object({
  slug: z
    .string()
    .trim()
    .min(1)
    .max(50)
    .regex(/^[a-zA-Z0-9_-]+$/)
    .nullable()
    .optional()
    .default(null),
  expiresAt: z
    .string()
    .datetime({ offset: true })
    .nullable()
    .optional()
    .default(null),
  showMap: z.boolean().default(true),
  showStats: z.boolean().default(false),
  showFlightList: z.boolean().default(false),
  flightSelection: z.enum(ShareFlightSelections).optional(),
  dateFrom: z.string().date().nullable().optional().default(null),
  dateTo: z.string().date().nullable().optional().default(null),
  showFlightNumbers: z.boolean().default(true),
  showAirlines: z.boolean().default(true),
  showAircraft: z.boolean().default(false),
  showTimes: z.boolean().default(false),
  showTracks: z.boolean().default(false),
  showDates: z.boolean().default(true),
  showSeat: z.boolean().default(false),
});
