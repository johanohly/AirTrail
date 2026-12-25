import { z } from 'zod';

import {
  FlightDatePrecisions,
  SeatClasses,
  SeatTypes,
  type CreateFlight,
} from '#lib/db/types.ts';
import {
  MAX_FLIGHT_TEXT_LENGTH,
  MAX_GUEST_NAME_LENGTH,
  MAX_NOTE_LENGTH,
  MAX_SEAT_NUMBER_LENGTH,
} from '#lib/flight/fields.ts';
import { flightTrackInputSchema } from '#lib/track/schema.ts';
import { MAX_MANUAL_DISTANCE_KM } from '#lib/utils/flight-distance.ts';
import { flightReasonSchema } from '#lib/utils/flight-reasons.ts';

const text = (field: string, max = MAX_FLIGHT_TEXT_LENGTH) =>
  z.string().max(max, `${field} is too long`).nullable().default(null);
const time = z.string().datetime({ offset: true }).nullable().default(null);
const id = z.number().int().positive();

// The timezone dates the takeoff and landing found in a track. Everything else
// about an airport comes from the database.
const airport = z.object({ id, tz: z.string() }, 'Both airports are required');
const reference = z.object({ id }).nullable().default(null);

const passenger = z.object({
  userId: z.string().min(1).nullable(),
  guestName: text('Guest name', MAX_GUEST_NAME_LENGTH),
  seat: z.enum(SeatTypes).nullable().default(null),
  seatNumber: text('Seat number', MAX_SEAT_NUMBER_LENGTH),
  seatClass: z.enum(SeatClasses).nullable().default(null),
  flightReason: flightReasonSchema.default(null),
});

/*
 * A flight as the importers in the browser send it. Unknown keys are dropped:
 * the values are written to the database as they are.
 */
export const importedFlightSchema = z.object({
  date: z.string().date(),
  datePrecision: z.enum(FlightDatePrecisions).default('day'),
  from: airport,
  to: airport,
  departure: time,
  arrival: time,
  departureScheduled: time,
  arrivalScheduled: time,
  takeoffScheduled: time,
  takeoffActual: time,
  landingScheduled: time,
  landingActual: time,
  duration: z.number().int().nullable().default(null),
  manualDistance: z
    .number()
    .positive()
    .max(MAX_MANUAL_DISTANCE_KM)
    .nullable()
    .optional(),
  departureTerminal: text('Departure terminal'),
  departureGate: text('Departure gate'),
  arrivalTerminal: text('Arrival terminal'),
  arrivalGate: text('Arrival gate'),
  departureRunway: text('Departure runway'),
  arrivalRunway: text('Arrival runway'),
  flightNumber: text('Flight number'),
  aircraftReg: text('Aircraft registration'),
  note: text('Note', MAX_NOTE_LENGTH),
  aircraft: reference,
  airline: reference,
  passengers: z.array(passenger).min(1, 'Add at least one passenger'),
  track: flightTrackInputSchema.nullable().optional(),
}) satisfies z.ZodType<CreateFlight>;
