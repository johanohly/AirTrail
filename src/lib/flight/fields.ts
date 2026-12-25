/*
 * The longest text a flight can store. The form, the API and the importers all
 * use these, because a flight one of them accepts must stay editable in the
 * form and restorable from a backup.
 */
export const MAX_FLIGHT_TEXT_LENGTH = 500;
export const MAX_NOTE_LENGTH = 10_000;
export const MAX_GUEST_NAME_LENGTH = 100;
export const MAX_SEAT_NUMBER_LENGTH = 20;
