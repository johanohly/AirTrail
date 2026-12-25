import { z } from 'zod';

import { FlightDatePrecisions, SeatClasses, SeatTypes } from '#lib/db/types.ts';
import {
  MAX_FLIGHT_TEXT_LENGTH,
  MAX_GUEST_NAME_LENGTH,
  MAX_NOTE_LENGTH,
  MAX_SEAT_NUMBER_LENGTH,
} from '#lib/flight/fields.ts';
import { flightAirportSchema } from '#lib/zod/airport.ts';
import { aircraftSchema } from '#lib/zod/aircraft.ts';
import { airlineSchema } from '#lib/zod/airline.ts';
import { flightTrackInputSchema } from '#lib/track/schema.ts';
import { MAX_MANUAL_DISTANCE_KM } from '#lib/utils/flight-distance.ts';
import { flightReasonSchema } from '#lib/utils/flight-reasons.ts';

const regex24h = /^([01]?\d|2[0-3])(?::|\.|)[0-5]\d(?:\s?(?:am|pm))?$/i;
const regex12hLike = /^\d{1,2}(?::|\.|)\d{2}\s?(?:am|pm)$/i;
const regex12h = /^([1-9]|1[0-2])(?::|\.|)[0-5]\d\s?(?:am|pm)$/i;

const timePrimitive = z
  .string()
  .refine((value) => {
    // Always allow empty string (to allow the user to delete the input)
    if (value === '') return true;

    return regex24h.test(value);
  }, 'Invalid 24-hour format')
  .refine((value) => {
    // Skip 12-hour check if empty or not possibly 12-hour format (caught by the previous refine)
    if (value === '' || !regex12hLike.test(value)) return true;

    return regex12h.test(value);
  }, 'Invalid 12-hour format')
  .nullable();

const dateTimePrimitive = z.string().datetime({ offset: true });

type FlightDepartureDateFields = {
  datePrecision: (typeof FlightDatePrecisions)[number];
  departure: string | null;
  departureScheduled: string | null;
};

export const validateFlightDepartureDate = (
  data: FlightDepartureDateFields,
  ctx: z.RefinementCtx,
) => {
  if (data.datePrecision !== 'day') {
    if (!data.departure) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['departure'],
        message: 'Select a departure date',
      });
    }
    return;
  }

  if (!data.departure && !data.departureScheduled) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['departure'],
      message: 'Select a departure date',
    });
  }
};

export const flightAirportsSchema = z.object({
  from: flightAirportSchema
    .nullable()
    .default(null)
    .refine((value) => value !== null, 'Select a departure airport'),
  to: flightAirportSchema
    .nullable()
    .default(null)
    .refine((value) => value !== null, 'Select an arrival airport'),
});

export const flightDateTimeSchema = z.object({
  datePrecision: z.enum(FlightDatePrecisions).default('day'),
  departure: z
    .string()
    .datetime({ offset: true, message: 'Select a departure date' })
    .nullable(),
  departureTime: timePrimitive,
  departureScheduled: dateTimePrimitive.nullable(),
  departureScheduledTime: timePrimitive,
  arrival: z
    .string()
    .datetime({ offset: true, message: 'Select an arrival date' })
    .nullable(),
  arrivalTime: timePrimitive,
  arrivalScheduled: dateTimePrimitive.nullable(),
  arrivalScheduledTime: timePrimitive,
  takeoffScheduled: dateTimePrimitive.nullable(),
  takeoffScheduledTime: timePrimitive,
  takeoffActual: dateTimePrimitive.nullable(),
  takeoffActualTime: timePrimitive,
  landingScheduled: dateTimePrimitive.nullable(),
  landingScheduledTime: timePrimitive,
  landingActual: dateTimePrimitive.nullable(),
  landingActualTime: timePrimitive,
});

export const flightPassengerSchema = z
  .object({
    id: z.number().int().positive().optional(),
    userId: z.string().nullable(),
    guestName: z
      .string()
      .max(MAX_GUEST_NAME_LENGTH, 'Guest name is too long')
      .nullable(),
    seat: z.enum(SeatTypes).nullable(),
    seatNumber: z
      .string()
      .max(MAX_SEAT_NUMBER_LENGTH, 'Seat number is too long')
      .nullable(),
    seatClass: z.enum(SeatClasses).nullable(),
    flightReason: flightReasonSchema.default(null),
    customFields: z.record(z.string(), z.unknown()).default({}),
  })
  .refine((data) => data.userId ?? data.guestName, {
    message: 'Select a user or add a guest name',
    path: ['userId'],
  });

export const flightPassengerInformationSchema = z.object({
  passengers: flightPassengerSchema
    .array()
    .min(1, 'Add at least one passenger')
    .refine((data) => data.some((passenger) => passenger.userId), {
      message: 'At least one passenger must be assigned to a user',
    })
    .default([
      {
        userId: '<USER_ID>',
        guestName: null,
        seat: null,
        seatNumber: null,
        seatClass: null,
        flightReason: null,
        customFields: {},
      },
    ]),
});

export const flightOptionalInformationSchema = z.object({
  id: z.number().optional(), // Only for editing an existing flight
  airline: airlineSchema.nullable(),
  flightNumber: z
    .string()
    .max(MAX_FLIGHT_TEXT_LENGTH, 'Flight number is too long')
    .nullable(),
  aircraft: aircraftSchema.nullable(),
  aircraftReg: z
    .string()
    .max(MAX_FLIGHT_TEXT_LENGTH, 'Aircraft registration is too long')
    .nullable(),
  note: z.string().max(MAX_NOTE_LENGTH, 'Note is too long').nullable(),
  /** Kilometres, whatever unit the form shows it in. */
  manualDistance: z
    .number()
    .positive('Enter a distance above zero')
    .max(MAX_MANUAL_DISTANCE_KM, 'Distance is too long')
    .nullable()
    .optional(),
  departureTerminal: z
    .string()
    .max(MAX_FLIGHT_TEXT_LENGTH)
    .nullable()
    .optional(),
  departureGate: z.string().max(MAX_FLIGHT_TEXT_LENGTH).nullable().optional(),
  arrivalTerminal: z.string().max(MAX_FLIGHT_TEXT_LENGTH).nullable().optional(),
  arrivalGate: z.string().max(MAX_FLIGHT_TEXT_LENGTH).nullable().optional(),
  departureRunway: z.string().max(MAX_FLIGHT_TEXT_LENGTH).nullable().optional(),
  arrivalRunway: z.string().max(MAX_FLIGHT_TEXT_LENGTH).nullable().optional(),
});

export const flightCustomFieldsSchema = z.object({
  // Map of custom field key/fieldId -> value.
  customFields: z.record(z.string(), z.unknown()).default({}),
});

export const flightTrackSchema = z.object({
  track: flightTrackInputSchema.nullable().optional(),
});

export const flightSchema = flightAirportsSchema
  .merge(flightDateTimeSchema)
  .merge(flightOptionalInformationSchema)
  .merge(flightPassengerInformationSchema)
  .merge(flightCustomFieldsSchema)
  .merge(flightTrackSchema);

export const flightFormSchema = flightSchema.superRefine(
  validateFlightDepartureDate,
);

export type FlightFormData = z.infer<typeof flightSchema>;
