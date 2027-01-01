import type { FlightColumnId } from './flight-columns';
import { columnFormats, dateOrders } from './column-formats';
import { readFlights, type CsvAnswers, type CsvInput } from './read-flights';
import type { CsvRow } from './read-table';
import { readDuration } from './read-values';

/** Routes that are enough to tell local times from UTC. */
const MAX_ROUTES = 60;
/** Minutes, as files round their times and durations. */
const MAX_DIFFERENCE = 10;

/*
 * UTC when the durations in the file only add up that way, as in a logbook
 * kept in UTC. Flights within one time zone fit both and say nothing.
 */
export const suggestTimesIn = async (
  input: CsvInput,
): Promise<CsvAnswers['timesIn']> => {
  const { table, columns, fields } = input;
  const indexOf = (id: FlightColumnId) =>
    columns.find(({ target }) => target === id)?.index ?? -1;
  const duration = columns.find(({ target }) => target === 'duration');
  const needed = [indexOf('departure'), indexOf('arrival')];
  if (!duration || needed.includes(-1)) return 'local';

  // One flight of each route, since the others say the same.
  const routes = new Map<string, CsvRow>();
  const placeColumns = ['from', 'to', 'route'] as const;
  for (const row of table.rows) {
    if (![...needed, duration.index].every((index) => row.cells[index]))
      continue;
    const route = placeColumns
      .map((id) => row.cells[indexOf(id)] ?? '')
      .join('|');
    if (!routes.has(route)) routes.set(route, row);
    if (routes.size === MAX_ROUTES) break;
  }
  const sample = { ...table, rows: [...routes.values()] };
  const { orders } = dateOrders(columns, fields, input.answers.order);
  const format = columnFormats([duration], table.separator, orders) //
    .get(duration.index)!;
  const stated = new Map(
    sample.rows.map(({ row, cells }) => [
      row,
      readDuration(cells[duration.index]!, format),
    ]),
  );

  const fits = async (timesIn: CsvAnswers['timesIn']) => {
    const { flights, flightRows } = await readFlights({
      ...input,
      table: sample,
      answers: { ...input.answers, timesIn },
    });
    return new Set(
      flightRows.flatMap(({ row }, index) => {
        const minutes = stated.get(row);
        const { duration, departure, arrival } = flights[index]!;
        const isFit =
          typeof minutes === 'number' &&
          departure !== null &&
          arrival !== null &&
          Math.abs((duration ?? 0) / 60 - minutes) <= MAX_DIFFERENCE;
        return isFit ? [row] : [];
      }),
    );
  };
  const [local, utc] = [await fits('local'), await fits('utc')];
  const onlyUtc = [...utc].filter((row) => !local.has(row)).length;
  const onlyLocal = [...local].filter((row) => !utc.has(row)).length;
  return onlyUtc > onlyLocal * 4 ? 'utc' : 'local';
};
