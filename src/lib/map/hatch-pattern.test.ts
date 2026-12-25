import { describe, expect, it } from 'vitest';

import { createHatchPattern } from './hatch-pattern.ts';

const alphaRows = ({
  width,
  data,
}: ReturnType<typeof createHatchPattern>): number[][] =>
  Array.from({ length: width }, (_, y) =>
    Array.from({ length: width }, (_, x) => data[(y * width + x) * 4 + 3]!),
  );

describe('createHatchPattern', () => {
  it('scales the tile by the pixel ratio', () => {
    const { width, height, data } = createHatchPattern([154, 14, 14], 3, 2);

    expect([width, height, data.length]).toEqual([6, 6, 6 * 6 * 4]);
    expect([...data.slice(0, 3)]).toEqual([154, 14, 14]);
  });

  it.each([3, 6])('continues lines across the edges at %i px', (size) => {
    const rows = alphaRows(createHatchPattern([0, 0, 0], size, 2));

    rows.forEach((row, y) => {
      expect(rows[(y + 1) % rows.length]).toEqual([...row.slice(1), row[0]]);
    });
  });

  it.each([3, 6])('keeps the map visible between lines at %i px', (size) => {
    const alphas = alphaRows(createHatchPattern([0, 0, 0], size, 2)).flat();
    const covered =
      alphas.reduce((sum, alpha) => sum + alpha, 0) / alphas.length / 255;

    expect(Math.max(...alphas)).toBe(255);
    expect(Math.min(...alphas)).toBe(0);
    expect(covered).toBeGreaterThan(0.3);
    expect(covered).toBeLessThan(0.45);
  });
});
