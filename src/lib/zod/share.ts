import { z } from 'zod';

import { ShareFlightSelections } from '#lib/db/types.ts';

export const baseShareSchema = z.object({
  showMap: z.boolean().default(true),
  showStats: z.boolean().default(false),
  showFlightList: z.boolean().default(false),
  flightSelection: z.enum(ShareFlightSelections).default('all'),
  dateFrom: z.string().optional(),
  dateTo: z.string().optional(),
  showFlightNumbers: z.boolean().default(true),
  showAirlines: z.boolean().default(true),
  showAircraft: z.boolean().default(false),
  showTimes: z.boolean().default(false),
  showTracks: z.boolean().default(false),
  showDates: z.boolean().default(true),
  showSeat: z.boolean().default(false),
});

export const shareSchema = z
  .object({
    id: z.number().optional(),
    slug: z
      .string()
      .regex(
        /^[a-zA-Z0-9_-]+$/,
        'Share URL can only contain letters, numbers, hyphens, and underscores',
      )
      .min(1, 'Share URL is required')
      .max(50, 'Share URL must be 50 characters or less'),
    /** The day picked in the date field. */
    expiresAt: z.string().optional(),
    /** The exact expiry for that day, worked out in the browser. */
    customExpiresAt: z.date().optional(),
    expiryOption: z
      .enum(['never', '1day', '1week', '1month', '3months', 'custom'])
      .default('never'),
  })
  .merge(baseShareSchema)
  .refine((share) => share.expiryOption !== 'custom' || share.expiresAt, {
    message: 'Select an expiry date',
    path: ['expiresAt'],
  });
