import { expect, it } from 'vitest';

import { pictureTrack } from './picture-track';

it('drops points that lie on the line and keeps the turns', () => {
  const straight = Array.from({ length: 50 }, (_, i) => [i / 10, 0, 9000]);
  const bend = [...straight, [4.9, 1], [4.9, 2]];
  expect(pictureTrack(straight)).toEqual([
    [0, 0],
    [4.9, 0],
  ]);
  expect(pictureTrack(bend)).toEqual([
    [0, 0],
    [4.9, 0],
    [4.9, 2],
  ]);
});

it('keeps counting longitude across the date line', () => {
  expect(
    pictureTrack([
      [179, 10],
      [-179, 10],
      [-170, 0],
    ]),
  ).toEqual([
    [179, 10],
    [181, 10],
    [190, 0],
  ]);
  expect(pictureTrack([[179, 10]])).toBeNull();
});
