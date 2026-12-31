import { randomUUID } from 'node:crypto';

import { airportsFactory } from '@test/factories/airports';
import { flightsFactory } from '@test/factories/flights';
import { usersFactory } from '@test/factories/users';
import { JFK, LHR } from '@test/fixtures/airports';
import { isoInstant, latestFlightFor } from '@test/helpers/flight-db';
import { db, expect, test } from '@test/index';

import { hashSha256 } from '#lib/server/utils/hash.ts';

const at = (time: string) => Date.parse(`2026-12-10T${time}Z`) / 1000;

// Leaves the gate at 13:21, takes off at 13:40, lands at 20:02 and parks at
// 20:11, all UTC.
const track = {
  sourceFormat: 'csv',
  sourceName: null,
  coordinates: [
    [-73.7781, 40.6413, 0],
    [-73.7781, 40.6423, 0],
    [-73.79, 40.65, 0],
    [-73.8, 40.66, 300],
    [-0.44, 51.47, 300],
    [-0.45, 51.47, 0],
    [-0.46, 51.471, 0],
    [-0.46, 51.472, 0],
  ],
  times: [
    at('13:20:00'),
    at('13:21:00'),
    at('13:39:30'),
    at('13:40:00'),
    at('20:01:30'),
    at('20:02:00'),
    at('20:10:30'),
    at('20:11:00'),
  ],
};

test('the API and MCP fill gate times from a track, and replace one on request', async ({
  request,
}) => {
  const { user } = await usersFactory.create();
  const { airport: from } = await airportsFactory.getOrCreate(JFK);
  const { airport: to } = await airportsFactory.getOrCreate(LHR);
  const { flight } = await flightsFactory.create({
    userId: user.id,
    date: '2026-12-10',
    fromId: from.id,
    toId: to.id,
    departure: '2026-12-10T13:40:00.000Z',
  });
  const key = `key_${randomUUID()}`;
  await db
    .insertInto('apiKey')
    .values({
      name: 'e2e',
      userId: user.id,
      key: hashSha256(key),
      scopes: ['tracks.read', 'tracks.write', 'flight.update.own'],
    })
    .execute();
  const headers = { Authorization: `Bearer ${key}` };

  const response = await request.put(`/api/v1/flights/${flight.id}/track`, {
    headers,
    data: track,
  });
  expect(response.status(), await response.text()).toBe(200);
  const { fill } = await response.json();
  expect(fill.departure).toMatchObject({
    action: 'kept',
    proposed: '2026-12-10T13:21:00.000Z',
  });
  expect(fill.arrival.action).toBe('filled');
  let saved = await latestFlightFor(user.id, from.id, to.id);
  expect(isoInstant(saved.departure)).toBe('2026-12-10T13:40:00.000Z');
  expect(isoInstant(saved.arrival)).toBe('2026-12-10T20:11:00.000Z');
  expect(saved.duration).toBe(6 * 3600 + 31 * 60);

  const call = await request.post('/api/mcp', {
    headers: { ...headers, Accept: 'application/json, text/event-stream' },
    data: {
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: {
        name: 'airtrail_set_flight_track',
        arguments: { id: flight.id, ...track, overwrite: ['departure'] },
      },
    },
  });
  expect(await call.text()).toContain('overwritten');
  saved = await latestFlightFor(user.id, from.id, to.id);
  expect(isoInstant(saved.departure)).toBe('2026-12-10T13:21:00.000Z');
  expect(saved.duration).toBe(6 * 3600 + 50 * 60);
});
