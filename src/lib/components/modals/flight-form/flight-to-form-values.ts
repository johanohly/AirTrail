import { FLIGHT_TIME_NAMES, mapNames } from '#lib/flight/fields.ts';
import type { FlightData } from '#lib/utils/index.ts';
import { decomposeToLocal } from '#lib/utils/datetime/index.ts';

const DEPARTURE_TIMES: readonly string[] = [
  'departure',
  'departureScheduled',
  'takeoffScheduled',
  'takeoffActual',
];

/*
 * A stored flight as the flight form shows it: each time split into a date and
 * a time of day in its airport's zone. The server's `flightValuesFromForm` is
 * the way back, so saving an untouched form must leave the flight as it was.
 */
export const flightToFormValues = (flight: FlightData, locale: string) => {
  const { raw } = flight;
  const isPartialDate = raw.datePrecision !== 'day';
  const dateAnchor =
    // Without a `dateStart`, the stored date doesn't exist.
    raw.date && flight.dateStart
      ? new Date(`${raw.date.slice(0, 10)}T00:00:00.000Z`).toISOString()
      : null;

  const local = mapNames(FLIGHT_TIME_NAMES, (name) => {
    // A partial date stores its first day in `departure`, which isn't a time.
    if (isPartialDate && (name === 'departure' || name === 'arrival'))
      return { date: null, time: null };
    const airport = DEPARTURE_TIMES.includes(name) ? flight.from : flight.to;
    return decomposeToLocal(raw[name], airport?.tz ?? 'UTC', locale);
  });

  return {
    ...(raw as unknown as Omit<typeof raw, 'id' | 'date' | 'duration'>),
    passengers: raw.passengers.map((passenger) => ({
      ...passenger,
      customFields: {},
    })),
    from: flight.from ?? undefined,
    to: flight.to ?? undefined,
    customFields: {},
    departure: local.departure.date ?? dateAnchor,
    departureTime: local.departure.time,
    arrival: local.arrival.date,
    arrivalTime: local.arrival.time,
    departureScheduled: local.departureScheduled.date,
    departureScheduledTime: local.departureScheduled.time,
    arrivalScheduled: local.arrivalScheduled.date,
    arrivalScheduledTime: local.arrivalScheduled.time,
    takeoffScheduled: local.takeoffScheduled.date,
    takeoffScheduledTime: local.takeoffScheduled.time,
    takeoffActual: local.takeoffActual.date,
    takeoffActualTime: local.takeoffActual.time,
    landingScheduled: local.landingScheduled.date,
    landingScheduledTime: local.landingScheduled.time,
    landingActual: local.landingActual.date,
    landingActualTime: local.landingActual.time,
  };
};
