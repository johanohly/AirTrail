import { describe, expect, it } from 'vitest';

import { pictureDefaults, type PictureMap } from './picture';
import { playback } from './replay';

describe('the recap picture', () => {
  it('starts on the saved map and keeps picture choices separate', () => {
    const saved: PictureMap = { projection: 'globe', basemap: 'satellite' };
    const options = pictureDefaults(saved);
    expect(options).toEqual(saved);
    options.projection = 'mercator';
    options.basemap = 'default';
    expect(saved).toEqual({ projection: 'globe', basemap: 'satellite' });
  });

  it('shows the picture on completion and clears it on a new play or dismissal', () => {
    const end = playback(playback('closed', 'play'), 'end');
    expect(end).toBe('finished');
    expect(playback(end, 'play')).toBe('playing');
    expect(playback(end, 'pick')).toBe('paused');
    expect(playback(end, 'close')).toBe('closed');
  });

  it('skips the picture after stopping, pausing or selecting a trip', () => {
    expect(playback('playing', 'close')).toBe('closed');
    const paused = playback('playing', 'pause');
    expect(playback(playback(paused, 'play'), 'end')).toBe('closed');
    expect(playback(playback('playing', 'pick'), 'end')).toBe('closed');
    const trip = playback('closed', 'pick');
    expect(playback(playback(trip, 'play'), 'end')).toBe('closed');
  });
});
