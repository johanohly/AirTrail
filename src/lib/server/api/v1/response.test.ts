import { describe, expect, it } from 'vitest';

import { handleApiV1Error } from './response';

import { FlightDateOrderError } from '#lib/server/flight/date-order.ts';

describe('v1 errors', () => {
  it('names the field that is out of order', async () => {
    const response = handleApiV1Error(
      new FlightDateOrderError('arrival', 'Arrival must be after departure'),
    );
    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({
      error: {
        code: 'validation_failed',
        message: 'Arrival must be after departure',
        details: [{ path: ['arrival'] }],
      },
    });
  });
});
