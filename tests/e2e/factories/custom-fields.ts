import { db } from '@test/db';

type CustomFieldInput = {
  entityType: 'flight' | 'flight_passenger';
  key: string;
  label: string;
  fieldType: 'text' | 'duration';
};

/** Every form of the instance shows these, so they are never required. */
export const customFieldsFactory = {
  async getOrCreate(input: CustomFieldInput): Promise<{ id: number }> {
    await db
      .insertInto('customFieldDefinition')
      .values({ ...input, updatedAt: new Date() })
      .onConflict((oc) => oc.columns(['entityType', 'key']).doNothing())
      .execute();
    return await db
      .selectFrom('customFieldDefinition')
      .select('id')
      .where('entityType', '=', input.entityType)
      .where('key', '=', input.key)
      .executeTakeFirstOrThrow();
  },
};
