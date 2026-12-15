import { describe, expect, it } from 'vitest';

import { toolResult, withFill } from './tool';

describe('toolResult', () => {
  it('passes plain objects through as structuredContent', () => {
    const value = { id: 1, name: 'ATL' };
    expect(toolResult(value).structuredContent).toEqual(value);
  });

  it('wraps arrays, since MCP structuredContent must be an object', () => {
    const value = [{ id: 1 }, { id: 2 }];
    const result = toolResult(value);
    expect(result.structuredContent).toEqual({ value });
    expect(result.content[0]?.text).toBe(JSON.stringify(value));
  });

  it('wraps primitives and null', () => {
    expect(toolResult(42).structuredContent).toEqual({ value: 42 });
    expect(toolResult(null).structuredContent).toEqual({ value: null });
  });
});

describe('withFill', () => {
  const fill = {
    landingActual: { current: null, proposed: null, action: 'skipped' },
  };

  it('adds the fill report to the REST data, without an envelope', async () => {
    const data = { flight: { id: 7 }, changed: [] };
    expect(await withFill(Promise.resolve({ data, fill }))).toEqual({
      flight: { id: 7 },
      changed: [],
      fill,
    });
  });

  it('returns only the report when there is no data', async () => {
    expect(await withFill(Promise.resolve({ data: null, fill }))).toEqual({
      fill,
    });
  });
});
