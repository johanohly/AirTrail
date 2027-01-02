import { ALTERNATIVE_COLUMNS, FLIGHT_COLUMNS } from './flight-columns';

import { escapeCell } from '#lib/utils/csv.ts';
import type { CustomFieldDefinition } from '#lib/utils/custom-fields.ts';

/** Excel splits a CSV file at semicolons where the comma writes decimals. */
const localSeparator = (locale?: string) =>
  new Intl.NumberFormat(locale).format(1.5).includes(',') ? ';' : ',';

/*
 * An empty file with a column for every field, named so that an import matches
 * them all by itself. The byte order mark tells Excel that it is UTF-8.
 */
export const csvTemplate = (
  fields: readonly Pick<CustomFieldDefinition, 'label'>[],
  locale?: string,
) => {
  const names = [
    ...FLIGHT_COLUMNS.filter(({ id }) => !ALTERNATIVE_COLUMNS.includes(id)),
    ...fields,
  ].map(({ label }) => escapeCell(label));
  return `\uFEFF${names.join(localSeparator(locale))}\r\n`;
};
