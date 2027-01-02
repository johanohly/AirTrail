import { describe, expect, it } from 'vitest';

import { planFill, toMinute, type FillInput } from './fill-plan';

type Field = 'gate' | 'airline' | 'takeoff' | 'landing';

const plan = (
  inputs: FillInput<Field>[],
  options: Parameters<typeof planFill<Field>>[1] = {},
) => planFill(inputs, { ordered: [['takeoff', 'landing']], ...options });

const time = (
  field: 'takeoff' | 'landing',
  current: string | null,
  proposed: string | null,
  extra: Partial<Extract<FillInput<Field>, { kind: 'time' }>> = {},
): FillInput<Field> => ({ field, kind: 'time', current, proposed, ...extra });

describe('planFill', () => {
  it('fills empty fields and keeps ones that differ', () => {
    const { report, writes } = plan([
      { field: 'gate', kind: 'text', current: '  ', proposed: 'C33' },
      {
        field: 'airline',
        kind: 'entity',
        current: { id: 1, name: 'SAS' },
        proposed: { id: 2, name: 'Norse' },
      },
    ]);
    expect(report.gate).toEqual({
      current: null,
      proposed: 'C33',
      action: 'filled',
    });
    expect(report.airline).toEqual({
      current: 'SAS',
      proposed: 'Norse',
      action: 'kept',
    });
    expect(writes).toEqual(['gate']);
  });

  it('overwrites only the listed fields that differ', () => {
    const { report, writes } = plan(
      [
        { field: 'gate', kind: 'text', current: 'C30', proposed: 'C33' },
        {
          field: 'airline',
          kind: 'entity',
          current: { id: 1, name: 'SAS' },
          proposed: { id: 1, name: 'SAS' },
        },
      ],
      { overwrite: ['gate', 'airline'] },
    );
    expect(report.gate?.action).toBe('overwritten');
    expect(report.airline?.action).toBe('unchanged');
    expect(writes).toEqual(['gate']);
  });

  it('compares text without surrounding spaces and times to the minute', () => {
    const { report } = plan([
      { field: 'gate', kind: 'text', current: ' C33 ', proposed: 'C33' },
      time('takeoff', '2026-06-01T11:35:00.000Z', '2026-06-01T11:35:40.000Z'),
    ]);
    expect(report.gate?.action).toBe('unchanged');
    expect(report.takeoff?.action).toBe('unchanged');
  });

  it('matches unsaved entities by name', () => {
    const { report } = plan([
      {
        field: 'airline',
        kind: 'entity',
        current: { id: null, name: 'SAS' },
        proposed: { id: null, name: 'SAS' },
      },
    ]);
    expect(report.airline?.action).toBe('unchanged');
  });

  it('leaves out fields the source has nothing for, unless it says why', () => {
    const { report } = plan([
      { field: 'gate', kind: 'text', current: 'C30', proposed: null },
      time('takeoff', null, null, { skipReason: 'no-times' }),
    ]);
    expect(report).toEqual({
      takeoff: {
        current: null,
        proposed: null,
        action: 'skipped',
        reason: 'no-times',
      },
    });
  });

  it('counts an unreadable time as set but never equal', () => {
    const { report } = plan([
      time('takeoff', '11:35', '2026-06-01T11:35:00.000Z', {
        unreadable: true,
      }),
    ]);
    expect(report.takeoff?.action).toBe('kept');
  });

  it('skips writes that would put the end before the start', () => {
    const { report, writes } = plan([
      time('takeoff', '2026-06-01T12:00:00.000Z', null),
      time('landing', null, '2026-06-01T11:00:00.000Z'),
    ]);
    expect(report.landing).toMatchObject({
      action: 'skipped',
      reason: 'order',
    });
    expect(writes).toEqual([]);
  });

  it('checks the order against the values being written', () => {
    const inputs = [
      time('takeoff', '2026-06-01T12:00:00.000Z', '2026-06-01T10:00:00.000Z'),
      time('landing', null, '2026-06-01T11:00:00.000Z'),
    ];
    expect(plan(inputs).report.landing?.action).toBe('skipped');
    const overwritten = plan(inputs, { overwrite: ['takeoff'] });
    expect(overwritten.writes).toEqual(['takeoff', 'landing']);
  });
});

describe('toMinute', () => {
  it('floors to the minute', () => {
    expect(toMinute(new Date('2026-06-01T11:35:59.999Z'))).toBe(
      '2026-06-01T11:35:00.000Z',
    );
  });
});
