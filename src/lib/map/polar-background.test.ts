import { expect, it } from 'vitest';

import { offsetFromRossSea, polarSample } from './polar-background';

const center = { x: 195, y: 399 };
it('samples inside each edge with asymmetric dock padding', () => {
  expect(polarSample(center, { x: 195, y: 60 }, 390, 844)).toEqual({
    x: 195,
    y: 62,
  });
  expect(polarSample(center, { x: 195, y: 738 }, 390, 844)).toEqual({
    x: 195,
    y: 736,
  });
});
it('skips edges outside the viewport after zooming in', () => {
  expect(polarSample(center, { x: 195, y: -15 }, 390, 844)).toBeUndefined();
  expect(polarSample(center, { x: 195, y: 844 }, 390, 844)).toBeUndefined();
});
it('follows the pole when the map is rotated sideways', () => {
  expect(polarSample(center, { x: 30, y: 399 }, 390, 844)).toEqual({
    x: 32,
    y: 399,
  });
});
it('finds an exposed corner when the pole projects off screen', () => {
  const pixel = polarSample(center, { x: -55, y: 149 }, 390, 844);
  expect(pixel?.x).toBeGreaterThan(0);
  expect(pixel?.y).toBeGreaterThan(0);
  expect(pixel!.x + pixel!.y).toBeCloseTo(94 + 2 * Math.SQRT2);
});
it('samples the ice beside the Ross Sea in every copy of the world', () => {
  expect(offsetFromRossSea(10)).toBe(0);
  expect(offsetFromRossSea(170)).toBe(0);
  expect(offsetFromRossSea(-160)).toBe(-5);
  expect(offsetFromRossSea(-145)).toBe(5);
  expect(offsetFromRossSea(200)).toBe(-5);
  expect(offsetFromRossSea(-505)).toBe(5);
});
