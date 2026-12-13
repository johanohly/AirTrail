import { z } from 'zod';

import { TRPCError } from '@trpc/server';

import { pool } from '#lib/db/index.ts';
import { isPublicDemo } from '#lib/server/demo/mode.ts';
import { permissionProcedure, router } from '#lib/server/trpc.ts';

export const sqlRouter = router({
  execute: permissionProcedure('tools.sql.execute')
    .input(z.string())
    .mutation(async ({ input }) => {
      // The permission is never granted in a demo; this also covers the owner.
      if (isPublicDemo()) throw new TRPCError({ code: 'FORBIDDEN' });
      try {
        const res = await pool.query(input);
        return { cols: res.fields.map((f) => f.name), rows: res.rows };
      } catch (err) {
        return { error: err instanceof Error ? err.message : 'Query failed' };
      }
    }),
});
