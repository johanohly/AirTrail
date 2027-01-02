import { describe, expect, it } from 'vitest';

import { airportSchema } from './airport';

describe('airportSchema', () => {
  it.each([
    ['Europe/Copenhagen', true],
    ['America/Argentina/Buenos_Aires', true],
    ['America/Port-au-Prince', true],
    ['America/Indiana/Knox', true],
    ['US/Pacific', true],
    ['UTC', true],
    ['Mars/Olympus_Mons', false],
    ['', false],
  ])('checks that %s is a time zone', (tz, valid) => {
    expect(airportSchema.shape.tz.safeParse(tz).success).toBe(valid);
  });
});
