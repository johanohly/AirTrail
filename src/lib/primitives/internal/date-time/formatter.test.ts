import { describe, expect, it } from 'vitest';

import { createTimeFormatter } from './formatter';

describe('dayPeriod', () => {
  it.each(['en-US', 'en-AU', 'en-CA', 'ko-KR'])('tells AM from PM in %s', (locale) => {
    const { dayPeriod } = createTimeFormatter(locale);
    expect(dayPeriod(new Date(2024, 0, 15, 9, 30))).toBe('AM');
    expect(dayPeriod(new Date(2024, 0, 15, 21, 30))).toBe('PM');
  });

  it('has no PM on a 24-hour clock', () => {
    const evening = new Date(2024, 0, 15, 21, 30);
    expect(createTimeFormatter('fr-FR').dayPeriod(evening)).toBe('AM');
    expect(createTimeFormatter('en-US').dayPeriod(evening, 24)).toBe('AM');
  });
});
