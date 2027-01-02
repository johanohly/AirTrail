import { z } from 'zod';

import { authedProcedure, publicProcedure, router } from '../trpc';

import {
  listUserShares,
  deleteShare,
  getPublicShareData,
} from '#lib/server/utils/share.ts';

export const shareRouter = router({
  // List user's shares
  list: authedProcedure.query(async ({ ctx: { user } }) => {
    return await listUserShares(user.id);
  }),

  // Delete share
  delete: authedProcedure
    .input(z.string())
    .mutation(async ({ ctx: { user }, input }) => {
      return await deleteShare(user.id, parseInt(input));
    }),

  // Get public share data (no auth required)
  public: publicProcedure
    .input(z.object({ slug: z.string() }))
    .query(async ({ input }) => {
      return await getPublicShareData(input.slug);
    }),
});
