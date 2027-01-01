import { expect, it, vi } from 'vitest';

import { checkFlights } from './check-flights';

import type { CreateFlight } from '#lib/db/types.ts';
import type { FlightCheck } from '#lib/server/flight/check-import.ts';

const flights = (count: number, values: object = {}) =>
  Array.from({ length: count }, (_, index) => ({
    index: index * 2,
    flight: {
      date: `2024-01-${String((index % 28) + 1).padStart(2, '0')}`,
      from: { id: index, tz: 'UTC', name: 'Kastrup' },
      to: { id: 2, tz: 'UTC', name: 'Heathrow' },
      airline: { id: 3, name: 'SAS' },
      aircraft: null,
      note: String(index),
      ...values,
    } as unknown as CreateFlight,
  }));
const server = (limit = Infinity) =>
  vi.fn(async (sent: { note: string | null }[]): Promise<FlightCheck[]> => {
    if (sent.length > limit) throw new Error('Payload too large');
    return sent.map(({ note }) => ({ outcome: 'refused', problem: note! }));
  });

it('asks in parts of 500 and gives every answer to its own flight', async () => {
  const send = server();
  const checks = await checkFlights(flights(1200), send);
  expect(send.mock.calls.map(([sent]) => sent.length)).toEqual([500, 500, 200]);
  expect(checks.size).toBe(1200);
  for (const [index, { problem }] of checks)
    expect(problem).toBe(String(index / 2));
});

it('keeps look-alikes in one request', async () => {
  const send = server();
  const alike = flights(3, { date: '2024-02-01', from: { id: 1 } });
  await checkFlights([alike[0]!, ...flights(499), alike[1]!, alike[2]!], send);
  const counts = send.mock.calls.map(
    ([sent]) =>
      sent.filter((f) => (f as { date?: string }).date === '2024-02-01').length,
  );
  expect(counts.filter(Boolean)).toEqual([3]);
});

it('only names a track, and sends no more of an airport than it needs', async () => {
  const send = server();
  await checkFlights(flights(1, { track: { coordinates: [[1, 2]] } }), send);
  const [flight] = send.mock.calls[0]![0];
  expect(flight).toMatchObject({
    from: { id: 0, tz: 'UTC' },
    airline: { id: 3 },
    hasTrack: true,
  });
  expect(JSON.stringify(flight)).not.toMatch(/coordinates|Kastrup/);
});

it('halves a request that is too large, and gives up when that is no help', async () => {
  const checks = await checkFlights(flights(600), server(130));
  expect(checks.size).toBe(600);
  const down = server(0);
  await expect(checkFlights(flights(600), down)).rejects.toThrow();
  expect(down.mock.calls.length).toBeLessThan(8);
});
