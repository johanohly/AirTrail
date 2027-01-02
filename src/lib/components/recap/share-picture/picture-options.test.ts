import { describe, expect, it } from 'vitest';

import { pictureDefaults, type PictureMap } from './picture-options';

describe('the recap picture', () => {
  it('starts on the saved map and keeps picture choices separate', () => {
    const saved: PictureMap = {
      projection: 'globe',
      basemap: 'satellite',
      routeDisplay: 'tracks',
    };
    const options = pictureDefaults(saved);
    expect(options).toEqual(saved);
    options.projection = 'mercator';
    options.basemap = 'default';
    options.routeDisplay = 'points';
    expect(saved).toEqual({
      projection: 'globe',
      basemap: 'satellite',
      routeDisplay: 'tracks',
    });
  });
});
