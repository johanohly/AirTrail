import { json } from '@sveltejs/kit';
import { z } from 'zod';

import { getAircraftByIcao } from '#lib/server/utils/aircraft.ts';
import { getAirlineByIcao } from '#lib/server/utils/airline.ts';
import {
  getAirportByIata,
  getAirportByIcao,
} from '#lib/server/utils/airport.ts';
import { apiFlightWriter } from '#lib/server/api/v1/access.ts';
import { apiError, legacyApiRoute } from '#lib/server/utils/api.ts';
import { flightValuesFromForm } from '#lib/server/flight/flight-form-values.ts';
import { saveFlightAggregate } from '#lib/server/flight/save-flight.ts';
import { withTrackEventTimes } from '#lib/server/flight/track-times.ts';
import { aircraftSchema } from '#lib/zod/aircraft.ts';
import { airlineSchema } from '#lib/zod/airline.ts';
import { flightSchema, validateFlightDepartureDate } from '#lib/zod/flight.ts';

const defaultFlight = {
  // from, to and departure are required
  datePrecision: 'day',
  arrival: null,
  arrivalScheduled: null,
  departureTime: null,
  arrivalTime: null,
  departureScheduled: null,
  departureScheduledTime: null,
  arrivalScheduledTime: null,
  takeoffScheduled: null,
  takeoffScheduledTime: null,
  takeoffActual: null,
  takeoffActualTime: null,
  landingScheduled: null,
  landingScheduledTime: null,
  landingActual: null,
  landingActualTime: null,
  airline: null,
  flightNumber: null,
  aircraft: null,
  aircraftReg: null,
  note: null,
  customFields: {},
};

const defaultPassenger = {
  guestName: null,
  seat: null,
  seatNumber: null,
  seatClass: null,
  flightReason: null,
};

const saveApiFlightSchema = flightSchema
  .merge(
    z.object({
      from: z.string(),
      to: z.string(),
    }),
  )
  .merge(
    z.object({
      aircraft: aircraftSchema.shape.icao,
    }),
  )
  .merge(
    z.object({
      airline: airlineSchema.shape.icao,
    }),
  )
  .superRefine(validateFlightDepartureDate);

const dateTimeSchema = z.string().datetime({ offset: true });

const getAirportByCode = async (input: string) => {
  return (await getAirportByIcao(input)) ?? (await getAirportByIata(input));
};

export const POST = legacyApiRoute(async ({ principal, event }) => {
  const body = await event.request.json();
  const filled = {
    ...defaultFlight,
    ...body,
    passengers: Array.isArray(body.passengers ?? body.seats)
      ? (body.passengers ?? body.seats).map((s: unknown) => ({
          ...defaultPassenger,
          ...(s && typeof s === 'object' ? s : {}),
        }))
      : [],
  };
  const legacyFlightReason =
    typeof body.flightReason === 'string' ? body.flightReason : null;
  if (legacyFlightReason) {
    filled.passengers = filled.passengers.map(
      (passenger: Record<string, unknown>) => ({
        ...passenger,
        flightReason: passenger.flightReason ?? legacyFlightReason,
      }),
    );
  }
  const flight = {
    ...filled,
    departure: dateTimeSchema.safeParse(filled.departure).success
      ? filled.departure
      : filled.departure
        ? filled.departure + 'T10:00:00.000+00:00'
        : null,
    arrival: dateTimeSchema.safeParse(filled.arrival).success
      ? filled.arrival
      : filled.arrival
        ? filled.arrival + 'T10:00:00.000+00:00'
        : null,
  };

  const parsed = saveApiFlightSchema.safeParse(flight);
  if (!parsed.success) {
    return json(
      { success: false, errors: parsed.error.issues },
      { status: 400 },
    );
  }

  const from = await getAirportByCode(parsed.data.from);
  if (!from) {
    return apiError('Invalid departure airport');
  }

  const to = await getAirportByCode(parsed.data.to);
  if (!to) {
    return apiError('Invalid arrival airport');
  }

  let aircraft;
  if (parsed.data.aircraft) {
    aircraft = await getAircraftByIcao(parsed.data.aircraft);
    if (!aircraft) {
      return apiError('Invalid aircraft');
    }
  }

  let airline;
  if (parsed.data.airline) {
    airline = await getAirlineByIcao(parsed.data.airline);
    if (!airline) {
      return apiError('Invalid airline');
    }
  }

  const data = {
    ...parsed.data,
    from,
    to,
    aircraft: aircraft ?? null,
    airline: airline ?? null,
  };

  if (data.passengers[0]?.userId === '<USER_ID>') {
    data.passengers[0].userId = principal.user.id;
  }

  const prepared = flightValuesFromForm(data);
  if (!('values' in prepared)) {
    return apiError(prepared.message, 400);
  }

  const existingId = parsed.data.id ?? null;
  const values = withTrackEventTimes(prepared.values);
  const id = await saveFlightAggregate(apiFlightWriter(principal), {
    ...prepared,
    id: existingId,
    values,
    durationEstimated: !(values.departure && values.arrival),
  });
  return json({ success: true, ...(existingId === null ? { id } : {}) });
});
