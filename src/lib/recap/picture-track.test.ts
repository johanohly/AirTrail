import { expect, it } from 'vitest';

import { pictureTrack } from './picture-track';

it('leaves out altitudes and points that make no difference', () => {
  expect(
    pictureTrack([
      [12.65612, 0, 0],
      [13, 0, 900],
      [14, 0, 2000],
      [14, 1, 2000],
    ]),
  ).toEqual([
    [12.656, 0],
    [14, 0],
    [14, 1],
  ]);
});

it('keeps a long noisy recording small, with its turns', () => {
  const noisy = Array.from({ length: 4000 }, (_, i): [number, number] => [
    i / 100,
    Math.sin(i * 7) * 0.004 + (i > 2000 ? (i - 2000) / 100 : 0),
  ]);
  const track = pictureTrack(noisy);
  expect(track.length).toBeLessThanOrEqual(300);
  expect(
    track.some(([lon, lat]) => Math.abs(lon - 20) < 0.5 && Math.abs(lat) < 0.5),
  ).toBe(true);
});
