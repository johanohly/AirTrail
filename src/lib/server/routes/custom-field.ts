import { TRPCError } from '@trpc/server';
import type { RawBuilder } from 'kysely';
import { sql } from 'kysely';
import { z } from 'zod';

import { db } from '#lib/db/index.ts';
import {
  authedProcedure,
  permissionProcedure,
  router,
} from '#lib/server/trpc.ts';
import type { AuthorizationContext } from '#lib/server/authorization/context.ts';
import { canAccessFlight } from '#lib/server/authorization/flight.ts';
import {
  CUSTOM_FIELD_ENTITY_TYPES,
  CUSTOM_FIELD_KEY_PATTERN,
  CUSTOM_FIELD_TYPES,
  MAX_CUSTOM_FIELD_KEY_LENGTH,
  MAX_CUSTOM_FIELD_LABEL_LENGTH,
  MAX_NEW_CUSTOM_FIELDS,
  MIN_CUSTOM_FIELD_KEY_LENGTH,
  normalizeOptions,
  type EntityType,
  validateCustomFieldDefinition,
} from '#lib/utils/custom-fields.ts';

const entityTypeSchema = z.enum(CUSTOM_FIELD_ENTITY_TYPES);

/** Convert a JS value to a Kysely `::jsonb` expression, or null. */
const toJsonb = (value: unknown): RawBuilder<unknown> | null =>
  value != null ? sql`${JSON.stringify(value)}::jsonb` : null;
const fieldTypeSchema = z.enum(CUSTOM_FIELD_TYPES);

const validationSchema = z
  .object({
    regex: z.string().optional(),
    min: z.number().optional(),
    max: z.number().optional(),
    minLength: z.number().int().optional(),
    maxLength: z.number().int().optional(),
  })
  .partial();

const definitionInputSchema = z.object({
  entityType: entityTypeSchema,
  key: z
    .string()
    .min(MIN_CUSTOM_FIELD_KEY_LENGTH)
    .max(MAX_CUSTOM_FIELD_KEY_LENGTH)
    .regex(CUSTOM_FIELD_KEY_PATTERN),
  label: z.string().min(1).max(MAX_CUSTOM_FIELD_LABEL_LENGTH),
  description: z.string().max(200).nullable().optional(),
  fieldType: fieldTypeSchema,
  required: z.boolean().default(false),
  active: z.boolean().default(true),
  order: z.number().int().default(0),
  options: z.array(z.string().min(1)).optional(),
  defaultValue: z.any().optional(),
  validationJson: validationSchema.nullable().optional(),
});

const definitionColumns = (input: z.infer<typeof definitionInputSchema>) => ({
  entityType: input.entityType,
  key: input.key,
  label: input.label,
  description: input.description ?? null,
  fieldType: input.fieldType,
  required: input.required,
  active: input.active,
  order: input.order,
  options: toJsonb(input.options),
  defaultValue: toJsonb(input.defaultValue),
  validationJson: toJsonb(input.validationJson),
  updatedAt: new Date(),
});

const badRequest = (message: string): never => {
  throw new TRPCError({ code: 'BAD_REQUEST', message });
};

const ensureDefinitionIsValid = (
  input: z.infer<typeof definitionInputSchema>,
) => {
  const message = validateCustomFieldDefinition(input);
  if (message) badRequest(message);
};

async function assertEntityAccess(
  entityType: EntityType,
  entityId: string,
  authorization: AuthorizationContext,
) {
  if (entityType === 'flight') {
    const flightId = Number(entityId);
    if (!Number.isFinite(flightId)) {
      throw new TRPCError({ code: 'BAD_REQUEST' });
    }

    const flight = await db
      .selectFrom('flight')
      .select('id')
      .where('id', '=', flightId)
      .executeTakeFirst();

    if (!flight) {
      throw new TRPCError({ code: 'NOT_FOUND' });
    }

    if (!(await canAccessFlight(authorization, 'read', flightId))) {
      throw new TRPCError({ code: 'NOT_FOUND' });
    }
    return;
  }

  if (entityType === 'flight_passenger') {
    const passengerId = Number(entityId);
    if (!Number.isFinite(passengerId)) {
      throw new TRPCError({ code: 'BAD_REQUEST' });
    }

    const passenger = await db
      .selectFrom('flightPassenger')
      .select(['id', 'flightId'])
      .where('id', '=', passengerId)
      .executeTakeFirst();

    if (!passenger) throw new TRPCError({ code: 'NOT_FOUND' });
    if (!(await canAccessFlight(authorization, 'read', passenger.flightId))) {
      throw new TRPCError({ code: 'NOT_FOUND' });
    }
    return;
  }

  throw new TRPCError({ code: 'BAD_REQUEST' });
}

export const customFieldRouter = router({
  listDefinitions: authedProcedure
    .input(
      z.object({
        entityType: entityTypeSchema,
        includeInactive: z.boolean().optional(),
      }),
    )
    .query(async ({ input }) => {
      let q = db
        .selectFrom('customFieldDefinition')
        .selectAll()
        .where('entityType', '=', input.entityType)
        .orderBy('order', 'asc')
        .orderBy('label', 'asc');

      if (!input.includeInactive) {
        q = q.where('active', '=', true);
      }

      return await q.execute();
    }),

  createDefinition: permissionProcedure('custom_fields.manage')
    .input(definitionInputSchema)
    .mutation(async ({ input }) => {
      ensureDefinitionIsValid(input);

      return await db
        .insertInto('customFieldDefinition')
        .values(definitionColumns(input))
        .returningAll()
        .executeTakeFirstOrThrow();
    }),

  /** Creates them all or none, behind the fields there are. */
  createDefinitions: permissionProcedure('custom_fields.manage')
    .input(
      z
        .array(definitionInputSchema.omit({ order: true }))
        .min(1)
        .max(MAX_NEW_CUSTOM_FIELDS),
    )
    .mutation(async ({ input }) => {
      for (const definition of input)
        ensureDefinitionIsValid({ ...definition, order: 0 });

      const identity = ({
        entityType,
        key,
      }: {
        entityType: string;
        key: string;
      }) => `${entityType}:${key}`;
      return await db.transaction().execute(async (trx) => {
        const existing = await trx
          .selectFrom('customFieldDefinition')
          .select(['entityType', 'key', 'order'])
          .execute();
        const taken = new Set(existing.map(identity));
        for (const definition of input) {
          if (taken.has(identity(definition)))
            throw new TRPCError({
              code: 'CONFLICT',
              message: `A custom field with the key "${definition.key}" already exists`,
            });
          taken.add(identity(definition));
        }

        const first = Math.max(0, ...existing.map(({ order }) => order + 1));
        return await trx
          .insertInto('customFieldDefinition')
          .values(
            input.map((definition, index) =>
              definitionColumns({ ...definition, order: first + index }),
            ),
          )
          .returningAll()
          .execute();
      });
    }),

  updateDefinition: permissionProcedure('custom_fields.manage')
    .input(definitionInputSchema.extend({ id: z.number().int() }))
    .mutation(async ({ input }) => {
      ensureDefinitionIsValid(input);

      return await db
        .updateTable('customFieldDefinition')
        .set(definitionColumns(input))
        .where('id', '=', input.id)
        .where('entityType', '=', input.entityType)
        .returningAll()
        .executeTakeFirstOrThrow();
    }),

  addOption: permissionProcedure('custom_fields.manage')
    .input(z.object({ id: z.number().int(), option: z.string().min(1) }))
    .mutation(async ({ input }) => {
      return await db.transaction().execute(async (trx) => {
        // Locked, so that two people adding an option both keep theirs.
        const field = await trx
          .selectFrom('customFieldDefinition')
          .selectAll()
          .where('id', '=', input.id)
          .forUpdate()
          .executeTakeFirst();
        if (!field) {
          throw new TRPCError({
            code: 'NOT_FOUND',
            message: 'The custom field was deleted',
          });
        }
        if (field.fieldType !== 'select' && field.fieldType !== 'multi-select')
          badRequest('Only select fields have options');

        const options = normalizeOptions(field.options);
        if (options.includes(input.option)) return field;
        return await trx
          .updateTable('customFieldDefinition')
          .set({
            options: toJsonb([...options, input.option]),
            updatedAt: new Date(),
          })
          .where('id', '=', input.id)
          .returningAll()
          .executeTakeFirstOrThrow();
      });
    }),

  reorderDefinitions: permissionProcedure('custom_fields.manage')
    .input(
      z.object({
        entityType: entityTypeSchema,
        orderedIds: z.array(z.number().int()).max(100),
      }),
    )
    .mutation(async ({ input }) => {
      await db.transaction().execute(async (trx) => {
        for (let i = 0; i < input.orderedIds.length; i++) {
          await trx
            .updateTable('customFieldDefinition')
            .set({ order: i, updatedAt: new Date() })
            .where('id', '=', input.orderedIds[i]!)
            .where('entityType', '=', input.entityType)
            .execute();
        }
      });
    }),

  deleteDefinition: permissionProcedure('custom_fields.manage')
    .input(z.object({ id: z.number().int(), entityType: entityTypeSchema }))
    .mutation(async ({ input }) => {
      await db
        .deleteFrom('customFieldDefinition')
        .where('id', '=', input.id)
        .where('entityType', '=', input.entityType)
        .execute();
    }),

  getEntityValues: authedProcedure
    .input(z.object({ entityType: entityTypeSchema, entityId: z.string() }))
    .query(async ({ ctx: { authorization }, input }) => {
      await assertEntityAccess(input.entityType, input.entityId, authorization);

      return await db
        .selectFrom('customFieldValue as v')
        .innerJoin('customFieldDefinition as d', 'd.id', 'v.fieldId')
        .select(['v.fieldId', 'v.value'])
        .where('v.entityType', '=', input.entityType)
        .where('v.entityId', '=', input.entityId)
        .where('d.active', '=', true)
        .execute();
    }),
});
