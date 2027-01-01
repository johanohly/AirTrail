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
  MAX_NEW_CUSTOM_FIELDS,
  newFieldKeys,
  normalizeOptions,
  type EntityType,
  validateCustomFieldDefinition,
} from '#lib/utils/custom-fields.ts';
import {
  customFieldInputSchema,
  newCustomFieldSchema,
  type CustomFieldInput,
} from '#lib/zod/custom-field.ts';

const entityTypeSchema = z.enum(CUSTOM_FIELD_ENTITY_TYPES);

/** Convert a JS value to a Kysely `::jsonb` expression, or null. */
const toJsonb = (value: unknown): RawBuilder<unknown> | null =>
  value != null ? sql`${JSON.stringify(value)}::jsonb` : null;

const definitionColumns = (input: CustomFieldInput) => ({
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

const ensureDefinitionIsValid = (input: CustomFieldInput) => {
  const message = validateCustomFieldDefinition(input);
  if (message) badRequest(message);
};

/** Gives each new field its key, and a place behind the fields there are. */
const placeNewFields = (
  fields: z.infer<typeof newCustomFieldSchema>[],
  existing: readonly { entityType: EntityType; key: string; order: number }[],
): CustomFieldInput[] => {
  const placed = new Map<(typeof fields)[number], CustomFieldInput>();
  for (const entityType of CUSTOM_FIELD_ENTITY_TYPES) {
    const own = fields.filter((field) => field.entityType === entityType);
    const others = existing.filter((field) => field.entityType === entityType);
    const taken = new Set(others.map(({ key }) => key));
    for (const { key, label } of own) {
      if (!key) continue;
      if (taken.has(key))
        badRequest(`${label}: there is a custom field "${key}" already`);
      taken.add(key);
    }
    const newKeys = newFieldKeys(
      own.flatMap(({ key, label }) => (key ? [] : [label])),
      taken,
    ).values();
    const first = Math.max(0, ...others.map(({ order }) => order + 1));
    for (const [index, field] of own.entries()) {
      const definition = {
        ...field,
        key: field.key ?? newKeys.next().value!,
        order: first + (field.order ?? index),
        active: true,
      };
      const message = validateCustomFieldDefinition(definition);
      if (message) badRequest(`${field.label}: ${message}`);
      placed.set(field, definition);
    }
  }
  return fields.map((field) => placed.get(field)!);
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
    .input(customFieldInputSchema)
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
    .input(z.array(newCustomFieldSchema).min(1).max(MAX_NEW_CUSTOM_FIELDS))
    .mutation(async ({ input }) => {
      return await db.transaction().execute(async (trx) => {
        const existing = await trx
          .selectFrom('customFieldDefinition')
          .select(['entityType', 'key', 'order'])
          .execute();
        const definitions = placeNewFields(input, existing);
        const created = await trx
          .insertInto('customFieldDefinition')
          .values(definitions.map(definitionColumns))
          .returningAll()
          .execute();
        // In the order they were sent.
        return definitions.map(({ entityType, key }) =>
          created.find(
            (field) => field.entityType === entityType && field.key === key,
          )!,
        );
      });
    }),

  updateDefinition: permissionProcedure('custom_fields.manage')
    .input(customFieldInputSchema.extend({ id: z.number().int() }))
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
