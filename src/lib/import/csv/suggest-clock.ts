import type { FlightColumnId } from './flight-columns';
import { columnStyles, dateOrders } from './column-styles';
import { readFlights, type CsvAnswers, type CsvSource } from './read-flights';
import type { CsvRow } from './read-table';
import { readDuration } from './read-values';

/** Rows that are enough to tell local times from UTC. */
const CLOCK_SAMPLE = 60;
const CLOCK_TOLERANCE = 10;

/*
 * UTC when the durations in the file only add up that way, as in a logbook
 * kept in UTC. Flights within one time zone fit both and say nothing.
 */
export const suggestClock = async (
  source: CsvSource,
): Promise<CsvAnswers['clock']> => {
  const { table, columns, fields } = source;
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
    if (routes.size === CLOCK_SAMPLE) break;
  }
  const sample = { ...table, rows: [...routes.values()] };
  const { orders } = dateOrders(columns, fields, source.answers.order);
  const style = columnStyles([duration], table.separator, orders) //
    .get(duration.index)!.durations;
  const stated = new Map(
    sample.rows.map(({ row, cells }) => [
      row,
      readDuration(cells[duration.index]!, style),
    ]),
  );

  const fits = async (clock: CsvAnswers['clock']) => {
    const { flights, sources } = await readFlights({
      ...source,
      table: sample,
      answers: { ...source.answers, clock },
    });
    return new Set(
      sources.flatMap(({ row }, index) => {
        const minutes = stated.get(row);
        const { duration, departure, arrival } = flights[index]!;
        const isFit =
          typeof minutes === 'number' &&
          departure !== null &&
          arrival !== null &&
          Math.abs((duration ?? 0) / 60 - minutes) <= CLOCK_TOLERANCE;
        return isFit ? [row] : [];
      }),
    );
  };
  const [local, utc] = [await fits('local'), await fits('utc')];
  const onlyUtc = [...utc].filter((row) => !local.has(row)).length;
  const onlyLocal = [...local].filter((row) => !utc.has(row)).length;
  return onlyUtc > onlyLocal * 4 ? 'utc' : 'local';
};
