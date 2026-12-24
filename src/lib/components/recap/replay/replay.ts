export type Playback = 'closed' | 'playing' | 'paused' | 'resumed' | 'finished';

// Only an uninterrupted play through the year ends with the picture.
export const playback = (
  state: Playback,
  action: 'play' | 'pause' | 'pick' | 'end' | 'close',
): Playback => {
  switch (action) {
    case 'play':
      return state === 'paused' ? 'resumed' : 'playing';
    case 'pause':
      return 'paused';
    case 'pick':
      return state === 'playing' || state === 'resumed' ? 'resumed' : 'paused';
    case 'end':
      return state === 'playing' ? 'finished' : 'closed';
    case 'close':
      return 'closed';
  }
};
