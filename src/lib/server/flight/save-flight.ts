import { z } from 'zod';

import { findDateOrderError, FlightDateOrderError } from './date-order';
import { flightValuesFromForm } from './flight-form-values';
import { passengerRecordsChanged } from './passenger-changes';

import { type ApiScope, flightScope } from '#lib/api/v1/scopes.ts';
import { db } from '#lib/db/index.ts';
import {
  createFlightPrimitiveWithConnection,
  getFlightPrimitive,
  PassengerResolutionError,
  resolveFlightPassengerChanges,
  updateFlightPrimitiveWithConnection,
} from '#lib/db/queries.ts';
import type {
  CreateFlight,
  DatabaseConnection,
  Flight,
} from '#lib/db/types.ts';
import { AuthorizationError } from '#lib/server/authorization/authorize.ts';
import type { AuthorizationContext } from '#lib/server/authorization/context.ts';
import {
  canAccessResolvedOwnership,
  canCreateFlight,
  flightOwnership,
} from '#lib/server/authorization/flight.ts';
import {
  CustomFieldValidationError,
  type EntityCustomFieldPlan,
  persistEntityCustomFieldPlan,
  prepareEntityCustomFieldPlan,
  validateEntityCustomFieldPlan,
} from '#lib/server/utils/custom-fields.ts';
import type { ErrorActionResult } from '#lib/utils/forms.ts';
import type { flightSchema } from '#lib/zod/flight.ts';

type FlightAggregatePlan = {
  flightPlan: EntityCustomFieldPlan;
  passengerPlan: EntityCustomFieldPlan;
  /** True when the passenger set or any passenger's custom fields changed. */
  passengersChanged: boolean;
};

/** Custom-field plans and the passenger-change decision. `existing` is null for a create. */
export const planFlightAggregate = async (
  trx: DatabaseConnection,
  {
    existing,
    values,
    customFields,
  }: {
    existing: Pick<Flight, 'id' | 'passengers'> | null;
    values: CreateFlight;
    customFields: Record<string, unknown>;
  },
): Promise<FlightAggregatePlan> => {
  const passengerChanges = existing
    ? resolveFlightPassengerChanges(existing.passengers, values.passengers)
    : null;
  const passengerEntities = passengerChanges
    ? passengerChanges.resolved.map(({ passenger, existing: resolved }) => ({
        entityId: resolved ? String(resolved.id) : null,
        values: passenger.customFields,
      }))
    : values.passengers.map((passenger) => ({
        entityId: null,
        values: passenger.customFields,
      }));
  const flightPlan = await prepareEntityCustomFieldPlan(trx, {
    entityType: 'flight',
    entities: [
      { entityId: existing ? String(existing.id) : null, values: customFields },
    ],
  });
  const passengerPlan = await prepareEntityCustomFieldPlan(trx, {
    entityType: 'flight_passenger',
    entities: passengerEntities,
  });
  const passengersChanged = existing
    ? passengerRecordsChanged(existing.passengers, values.passengers) ||
      passengerPlan.entities.some(({ changed }) => changed)
    : true;
  return { flightPlan, passengerPlan, passengersChanged };
};

/*
 * Writes a planned flight aggregate -- flight row, passengers, custom fields and
 * track -- inside the caller's transaction, validating the plans first.
 * Returns the flight id.
 */
export const persistFlightAggregate = async (
  trx: DatabaseConnection,
  {
    existing,
    values,
    plan,
  }: {
    existing: Pick<Flight, 'id'> | null;
    values: CreateFlight;
    plan: FlightAggregatePlan;
  },
): Promise<number> => {
  validateEntityCustomFieldPlan(plan.flightPlan);
  if (plan.passengersChanged) validateEntityCustomFieldPlan(plan.passengerPlan);
  if (existing) {
    const persisted = await updateFlightPrimitiveWithConnection(
      trx,
      existing.id,
      values,
    );
    await persistEntityCustomFieldPlan(trx, plan.flightPlan, [
      String(existing.id),
    ]);
    if (plan.passengersChanged)
      await persistEntityCustomFieldPlan(
        trx,
        plan.passengerPlan,
        persisted.map(({ id }) => String(id)),
      );
    return existing.id;
  }
  const created = await createFlightPrimitiveWithConnection(trx, values);
  await persistEntityCustomFieldPlan(trx, plan.flightPlan, [
    String(created.flightId),
  ]);
  await persistEntityCustomFieldPlan(
    trx,
    plan.passengerPlan,
    created.passengers.map(({ id }) => String(id)),
  );
  return created.flightId;
};

/**
 * Whether a stored flight's duration says more than an estimate for the new
 * values: it was given with the flight, such as by an import, rather than
 * worked out from times, and still belongs to the same route.
 */
const hasOwnDuration = (stored: Flight, values: CreateFlight) =>
  stored.duration !== null &&
  !(stored.departure && stored.arrival) &&
  stored.from?.id === values.from?.id &&
  stored.to?.id === values.to?.id;

/**
 * Who is writing a flight: their role, and for API callers the check that their
 * credential carries a scope. Session callers have no credential to check.
 */
export type FlightWriter = {
  authorization: AuthorizationContext;
  requireScope: (scope: ApiScope) => void;
};

export const sessionFlightWriter = (
  authorization: AuthorizationContext,
): FlightWriter => ({ authorization, requireScope: () => {} });

/*
 * The authorization and write of a flight aggregate, shared by the web form,
 * the legacy API, v1 REST and MCP. Role denials throw AuthorizationError and
 * credential denials come from `writer.requireScope`, so every surface enforces
 * the same rules against the same `plan.passengersChanged` the write uses.
 * Times in the wrong order throw FlightDateOrderError.
 */
export const saveFlightAggregate = async (
  { authorization, requireScope }: FlightWriter,
  {
    id,
    values,
    customFields,
    durationEstimated = false,
  }: {
    id: number | null;
    values: CreateFlight;
    customFields: Record<string, unknown>;
    durationEstimated?: boolean;
  },
): Promise<number> => {
  const dateOrderError = findDateOrderError(values);
  if (dateOrderError)
    throw new FlightDateOrderError(
      dateOrderError.field,
      dateOrderError.message,
    );

  // A null track deletes the stored one, so any track in the payload is a write.
  if (values.track !== undefined) requireScope('tracks.write');

  if (id === null) {
    const ownership = values.passengers.some(
      (passenger) => passenger.userId === authorization.userId,
    )
      ? 'own'
      : 'any';
    if (!canCreateFlight(authorization, values.passengers))
      throw new AuthorizationError(
        'The current role cannot create this flight',
      );
    requireScope(flightScope('create', ownership));
    if (values.passengers.length > 1)
      requireScope(flightScope('passengers.manage', ownership));
    return db.transaction().execute(async (trx) => {
      const plan = await planFlightAggregate(trx, {
        existing: null,
        values,
        customFields,
      });
      return persistFlightAggregate(trx, { existing: null, values, plan });
    });
  }

  return db.transaction().execute(async (trx) => {
    // Lock the row so a concurrent passenger removal commits before the
    // participation check reads, and a removed passenger can't re-add itself.
    await trx
      .selectFrom('flight')
      .select('id')
      .where('id', '=', id)
      .forUpdate()
      .executeTakeFirst();
    const existing = await getFlightPrimitive(trx, id);
    if (!existing) throw new AuthorizationError('Flight not found', 404);
    const ownership = await flightOwnership(authorization.userId, id, trx);
    if (!canAccessResolvedOwnership(authorization, 'update', ownership))
      throw new AuthorizationError('Flight not found', 404);
    requireScope(flightScope('update', ownership));

    const saved =
      durationEstimated && hasOwnDuration(existing, values)
        ? { ...values, duration: existing.duration }
        : values;
    const plan = await planFlightAggregate(trx, {
      existing,
      values: saved,
      customFields,
    });
    if (plan.passengersChanged) {
      if (
        !canAccessResolvedOwnership(
          authorization,
          'passengers.manage',
          ownership,
        )
      )
        throw new AuthorizationError('Flight not found', 404);
      requireScope(flightScope('passengers.manage', ownership));
    }
    return persistFlightAggregate(trx, { existing, values: saved, plan });
  });
};

export const validateAndSaveFlight = async (
  writer: FlightWriter,
  data: z.infer<typeof flightSchema>,
): Promise<ErrorActionResult> => {
  const prepared = flightValuesFromForm(data);
  if (!('values' in prepared)) return prepared;
  const updating = Boolean(data.id);
  try {
    const id = await saveFlightAggregate(writer, {
      id: data.id ?? null,
      ...prepared,
    });
    return updating
      ? { success: true, message: 'Flight updated successfully' }
      : { success: true, message: 'Flight added', id };
  } catch (e) {
    if (e instanceof AuthorizationError) {
      return {
        success: false,
        type: 'httpError',
        status: e.status,
        message: e.message,
      };
    }
    if (
      e instanceof CustomFieldValidationError ||
      e instanceof PassengerResolutionError
    ) {
      return { success: false, type: 'error', message: e.message };
    }
    console.error('Failed to save flight', e);
    return {
      success: false,
      type: 'error',
      message: updating ? 'Failed to update flight' : 'Failed to add flight',
    };
  }
};
