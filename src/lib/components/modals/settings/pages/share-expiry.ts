import { format, parseISO } from 'date-fns';

/*
 * The date field only holds a day. A share still set to the day it expires on
 * keeps its exact time, and a newly picked day lasts until it ends in the
 * browser's time zone.
 */
export const customExpiry = (day: string, current: Date | null) =>
  current && format(current, 'yyyy-MM-dd') === day
    ? current
    : parseISO(`${day}T23:59:59.999`);
