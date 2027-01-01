import type { TZDate } from '@date-fns/tz';
import { parseISO } from 'date-fns';
import { z } from 'zod';

import { findDateOrderError } from './date-order';
import { flightDuration } from './flight-duration';

import { pickAirportDetails } from '#lib/flight/fields.ts';
import type { CreateFlight } from '#lib/db/types.ts';
import {
  isBeforeEpoch,
  mergeTimeWithDate,
  parseLocalISO,
  toUtc,
} from '#lib/utils/datetime/index.ts';
import type { ErrorActionResult } from '#lib/utils/forms.ts';
import type { flightSchema } from '#lib/zod/flight.ts';

type FlightFormValues = {
  values: CreateFlight;
  /** The form has no duration, so without both times it's only an estimate. */
  durationEstimated: boolean;
  customFields: Record<string, unknown>;
};

/** Converts a submitted flight form into the values a write stores. */
export const flightValuesFromForm = (
  data: z.infer<typeof flightSchema>,
): ErrorActionResult | FlightFormValues => {
  const pathError = (path: string, message: string): ErrorActionResult => {
    return { success: false, type: 'path', path, message };
  };

  const toCanonicalDate = (iso: string) => iso.slice(0, 10);

  const parseDateTimeField = (
    date: string | null,
    time: string | null,
    tzId: string,
    path: string,
    start: TZDate | null = null,
  ) => {
    if (!date || !time) return { value: null as TZDate | null };
    try {
      const value = mergeTimeWithDate(date, time, tzId);
      // When the clocks go back, an end before its start is the second of the
      // repeated times.
      return start && value < start
        ? { value: mergeTimeWithDate(date, time, tzId, 'last') }
        : { value };
    } catch {
      return { error: pathError(path, 'Invalid time format') };
    }
  };

  const from = data.from;
  const to = data.to;

  const {
    datePrecision,
    flightNumber,
    aircraft,
    aircraftReg,
    airline,
    note,
    customFields = {},
    track,
  } = data;
  // Left undefined when a caller of the legacy save API omits it, so an
  // update keeps the stored value.
  const { manualDistance } = data;

  if (data.datePrecision !== 'day') {
    if (!data.departure) {
      return pathError('departure', 'Enter a 4-digit departure year');
    }

    const departureDate = parseISO(data.departure);
    if (isBeforeEpoch(departureDate)) {
      return pathError('departure', 'Too far in the past');
    }

    const duration = flightDuration({ from, to });

    const values = {
      from,
      to,
      duration,
      departure: data.departure,
      arrival: null,
      departureScheduled: null,
      arrivalScheduled: null,
      takeoffScheduled: null,
      takeoffActual: null,
      landingScheduled: null,
      landingActual: null,
      ...pickAirportDetails(data),
      date: toCanonicalDate(data.departure),
      datePrecision,
      flightNumber,
      aircraft,
      aircraftReg,
      airline,
      note,
      passengers: data.passengers,
      track,
      manualDistance,
    };

    return { values, customFields, durationEstimated: true };
  }

  // Either departure or departureScheduled must be set
  if (!data.departure && !data.departureScheduled) {
    return pathError('departure', 'Select a departure date');
  }

  // Use departure if available, otherwise fall back to departureScheduled for the date field
  const primaryDepartureDate = data.departure ?? data.departureScheduled;
  const departureDate = parseISO(primaryDepartureDate!);
  if (isBeforeEpoch(departureDate)) {
    // Y2K38
    return pathError(
      data.departure ? 'departure' : 'departureScheduled',
      'Too far in the past',
    );
  }

  // A time typed without a date is on the day of departure.
  const actualDay = primaryDepartureDate;
  const scheduledDay = data.departureScheduled ?? data.departure;

  const departureResult = parseDateTimeField(
    actualDay,
    data.departureTime,
    from.tz,
    'departureTime',
  );
  if (departureResult.error) return departureResult.error;
  const departure = departureResult.value;

  const departureScheduledResult = parseDateTimeField(
    scheduledDay,
    data.departureScheduledTime,
    from.tz,
    'departureScheduledTime',
  );
  if (departureScheduledResult.error) return departureScheduledResult.error;
  const departureScheduled = departureScheduledResult.value;

  const takeoffScheduledResult = parseDateTimeField(
    data.takeoffScheduled ?? scheduledDay,
    data.takeoffScheduledTime,
    from.tz,
    'takeoffScheduledTime',
  );
  if (takeoffScheduledResult.error) return takeoffScheduledResult.error;
  const takeoffScheduled = takeoffScheduledResult.value;

  const takeoffActualResult = parseDateTimeField(
    data.takeoffActual ?? actualDay,
    data.takeoffActualTime,
    from.tz,
    'takeoffActualTime',
  );
  if (takeoffActualResult.error) return takeoffActualResult.error;
  const takeoffActual = takeoffActualResult.value;

  const arrivalDate = data.arrival
    ? parseLocalISO(data.arrival, to.tz)
    : undefined;
  if (arrivalDate && isBeforeEpoch(arrivalDate)) {
    return pathError('arrival', 'Too far in the past');
  }
  if (arrivalDate && !data.arrivalTime) {
    return pathError('arrival', 'Cannot have arrival date without time');
  }

  // Without an actual departure, the schedule says which day it landed.
  const landedDay = departure
    ? actualDay
    : (data.arrivalScheduled ?? actualDay);

  const arrivalResult = parseDateTimeField(
    data.arrival ?? landedDay,
    data.arrivalTime,
    to.tz,
    'arrivalTime',
    departure,
  );
  if (arrivalResult.error) return arrivalResult.error;
  const arrival = arrivalResult.value;

  const arrivalScheduledResult = parseDateTimeField(
    data.arrivalScheduled ?? scheduledDay,
    data.arrivalScheduledTime,
    to.tz,
    'arrivalScheduledTime',
    departureScheduled,
  );
  if (arrivalScheduledResult.error) return arrivalScheduledResult.error;
  const arrivalScheduled = arrivalScheduledResult.value;

  const landingScheduledResult = parseDateTimeField(
    data.landingScheduled ?? scheduledDay,
    data.landingScheduledTime,
    to.tz,
    'landingScheduledTime',
    takeoffScheduled,
  );
  if (landingScheduledResult.error) return landingScheduledResult.error;
  const landingScheduled = landingScheduledResult.value;

  const landingActualResult = parseDateTimeField(
    data.landingActual ?? landedDay,
    data.landingActualTime,
    to.tz,
    'landingActualTime',
    takeoffActual,
  );
  if (landingActualResult.error) return landingActualResult.error;
  const landingActual = landingActualResult.value;

  const duration = flightDuration({
    from,
    to,
    departure,
    arrival,
    departureScheduled,
    arrivalScheduled,
  });

  const values = {
    from,
    to,
    duration,
    departure: departure ? toUtc(departure).toISOString() : null,
    arrival: arrival ? toUtc(arrival).toISOString() : null,
    departureScheduled: departureScheduled
      ? toUtc(departureScheduled).toISOString()
      : null,
    arrivalScheduled: arrivalScheduled
      ? toUtc(arrivalScheduled).toISOString()
      : null,
    takeoffScheduled: takeoffScheduled
      ? toUtc(takeoffScheduled).toISOString()
      : null,
    takeoffActual: takeoffActual ? toUtc(takeoffActual).toISOString() : null,
    landingScheduled: landingScheduled
      ? toUtc(landingScheduled).toISOString()
      : null,
    landingActual: landingActual ? toUtc(landingActual).toISOString() : null,
    ...pickAirportDetails(data),
    date: toCanonicalDate(primaryDepartureDate!),
    datePrecision,
    flightNumber,
    aircraft,
    aircraftReg,
    airline,
    note,
    passengers: data.passengers,
    track,
    manualDistance,
  };

  const dateOrderError = findDateOrderError(values);
  if (dateOrderError) {
    return pathError(dateOrderError.field, dateOrderError.message);
  }

  return {
    values,
    customFields,
    durationEstimated: !(departure && arrival),
  };
};
