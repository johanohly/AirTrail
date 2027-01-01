import type { EntityType, FieldType } from '#lib/utils/custom-fields.ts';
import { formatDuration } from '#lib/utils/duration-text.ts';
import type { BackupCustomField } from '#lib/zod/custom-field.ts';

/** More options than this are no help in a list, so it's a text instead. */
const MAX_SUGGESTED_OPTIONS = 50;
const LONG_TEXT = 100;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The types a value can be stored as, the most likely one first. */
const typesForValue = (value: unknown): FieldType[] => {
  if (typeof value === 'string') return ['text', 'textarea', 'date', 'select'];
  if (typeof value === 'number') return ['number', 'duration'];
  if (typeof value === 'boolean') return ['boolean'];
  if (Array.isArray(value))
    return value.every((one) => typeof one === 'string')
      ? ['multi-select']
      : [];
  if (!isObject(value)) return [];
  if ('tz' in value) return ['airport'];
  return 'iata' in value || 'iconPath' in value ? ['airline'] : ['aircraft'];
};

export const canHold = (type: FieldType, value: unknown) =>
  typesForValue(value).includes(type);

/** Other types that take every value of a field, without changing it. */
const WIDER_TYPES: Partial<Record<FieldType, FieldType[]>> = {
  text: ['textarea'],
  textarea: ['text'],
  select: ['text', 'textarea'],
  date: ['text', 'textarea'],
};
export const typesThatFit = (type: FieldType): FieldType[] => [
  type,
  ...(WIDER_TYPES[type] ?? []),
];

/** `Booking reference` for `booking_reference`. */
const labelFromKey = (key: string) => {
  const words = key.replaceAll('_', ' ').trim() || key;
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/*
 * What a field was, as far as its values tell. Backups from before AirTrail
 * wrote that down only have the values.
 */
export const suggestDefinition = (
  entityType: EntityType,
  key: string,
  values: readonly unknown[],
): { definition: BackupCustomField; types: FieldType[] } => {
  const counts = new Map<FieldType, number>();
  for (const value of values)
    for (const type of typesForValue(value))
      counts.set(type, (counts.get(type) ?? 0) + 1);
  const most = Math.max(0, ...counts.values());
  const options = [
    ...new Set(values.flat().filter((value) => typeof value === 'string')),
  ].filter(Boolean);
  const types = [...counts]
    .filter(([, count]) => count === most)
    .map(([type]) => type)
    .filter(
      (type) => type !== 'select' || options.length <= MAX_SUGGESTED_OPTIONS,
    );

  const suggest = (): FieldType => {
    if (types[0] !== 'text') return types[0] ?? 'text';
    const texts = values.filter((value) => typeof value === 'string');
    if (texts.every((text) => /^\d{4}-\d{2}-\d{2}$/.test(text))) return 'date';
    return texts.some((text) => text.length > LONG_TEXT || text.includes('\n'))
      ? 'textarea'
      : 'text';
  };
  return {
    types,
    definition: {
      entityType,
      key,
      label: labelFromKey(key),
      fieldType: suggest(),
      required: false,
      active: true,
      order: 0,
      options,
    },
  };
};

/** What a backup calls an airport, airline or aircraft: its code, or its name. */
export const referenceOf = (value: unknown) => {
  if (!isObject(value)) return null;
  const { icao, name } = value;
  if (typeof icao === 'string' && icao) return { code: icao, isCode: true };
  return typeof name === 'string' && name
    ? { code: name, isCode: false }
    : null;
};

/** A value of a backup as text. */
export const describeValue = (type: FieldType, value: unknown): string => {
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'number')
    return type === 'duration' ? formatDuration(value) : String(value);
  if (Array.isArray(value)) return value.map(String).join(', ');
  if (!isObject(value)) return String(value);
  return typeof value.name === 'string' && value.name
    ? value.name
    : (referenceOf(value)?.code ?? 'an unnamed value');
};
