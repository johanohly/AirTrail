import { decomposeToLocal } from '#lib/utils/datetime/parse.ts';

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

/*
 * AeroDataBox files a flight under its scheduled date, so a flight delayed
 * past midnight is only found by that date. A delay only moves the departure
 * later, so a scheduled date after the departure, or more than a day before
 * it, doesn't belong to it (the user moved the departure after an earlier
 * lookup), and the departure wins.
 */
export const getLookupDate = (formData: {
  departure: string | null;
  departureScheduled: string | null;
}): string | null => {
  const { departure, departureScheduled } = formData;
  if (!departureScheduled) return departure;
  if (!departure) return departureScheduled;

  const delay = Date.parse(departure) - Date.parse(departureScheduled);
  return delay >= 0 && delay <= ONE_DAY_MS ? departureScheduled : departure;
};

/*
 * A lookup without a date finds the flight's nearest date, which may not be
 * the day the user meant. Without an AeroDataBox key a result has no date, so
 * there is none to check.
 */
export const foundNearestDate = (
  lookupDate: string | null,
  resultDates: (Date | null)[],
) => !lookupDate && resultDates.some((date) => date !== null);

const dateAnchor = (date: string) => `${date.slice(0, 10)}T00:00:00.000Z`;

/*
 * The lookup date for a stored flight, from the same day anchors the edit form
 * fills its date pickers with: local days at the departure airport, and the
 * flight's date when it has no departure time.
 */
export const getStoredFlightLookupDate = (flight: {
  date: string;
  departure: string | null;
  departureScheduled: string | null;
  from: { tz: string } | null;
}): string | null => {
  const tz = flight.from?.tz ?? 'UTC';
  const localDay = (iso: string | null) =>
    decomposeToLocal(iso, tz, 'en-US').date;
  return getLookupDate({
    departure: localDay(flight.departure) ?? dateAnchor(flight.date),
    departureScheduled: localDay(flight.departureScheduled),
  });
};
