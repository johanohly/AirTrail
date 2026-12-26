import type { RecapYear } from '#lib/recap/types.ts';

import { playback, type Playback } from './replay';

type Segment = {
  kind: 'move' | 'fly' | 'hold';
  start: number;
  end: number;
  trip: number;
  /** Position in the year's flights, for `fly` segments. */
  leg: number;
};

const MOVE = 1000;
const HOLD = 700;
/** Longest a year may take to play. A fuller year plays faster instead. */
const BUDGET = 26_000;
/** How long each trip stays up when nothing is animated. */
const STILL = 2600;

const replaySegments = (year: RecapYear, still: boolean): Segment[] => {
  const segments: Segment[] = [];
  // A single trip has the replay to itself, and nowhere to move from.
  const single = year.groups.length === 1;
  let now = 0;
  const add = (
    kind: Segment['kind'],
    length: number,
    trip: number,
    leg = -1,
  ) => {
    segments.push({ kind, start: now, end: now + length, trip, leg });
    now += length;
  };
  year.groups.forEach((trip, t) => {
    if (still) {
      for (const l of trip.legs) add('fly', 0, t, l.i);
      add('hold', STILL, t);
      return;
    }
    add('move', single ? 400 : MOVE, t);
    for (const l of trip.legs)
      add(
        'fly',
        Math.min(2100, Math.max(800, 520 + (l.km ?? 0) * 0.25)) *
          (single ? 2 : 1),
        t,
        l.i,
      );
    add('hold', HOLD, t);
  });
  const pace = Math.min(1, BUDGET / now);
  return segments.map((s) => ({
    ...s,
    start: s.start * pace,
    end: s.end * pace,
  }));
};

/*
 * One clock runs the whole replay. What is drawn, where the camera looks and
 * where the playhead sits all follow from the time, so pausing, jumping and
 * playing on can't disagree with each other.
 */
export const createReplay = (
  getYear: () => RecapYear | null,
  still: () => boolean,
) => {
  let time = $state(0);
  let state = $state<Playback>('closed');
  const playing = $derived(state === 'playing' || state === 'resumed');
  const open = $derived(playing || state === 'paused');
  let frame = 0;
  let last = 0;

  const segments = $derived.by(() => {
    const year = getYear();
    return year ? replaySegments(year, still()) : [];
  });
  const total = $derived(segments.at(-1)?.end ?? 0);
  const current = $derived(
    segments.find((s) => time < s.end) ?? segments.at(-1),
  );
  const landed = $derived(
    segments.filter((s) => s.kind === 'fly' && s.end <= time).length,
  );
  const flying = $derived(
    current?.kind === 'fly'
      ? {
          leg: current.leg,
          t: (time - current.start) / (current.end - current.start),
        }
      : null,
  );

  const stop = (action: 'pause' | 'close' | 'end') => {
    state = playback(state, action);
    if (action !== 'pause') time = 0;
    cancelAnimationFrame(frame);
  };
  const tick = (now: number) => {
    // A tab that was in the background picks up where it left off.
    time += Math.min(100, now - last);
    last = now;
    if (time >= total) stop('end');
    else frame = requestAnimationFrame(tick);
  };
  const play = () => {
    if (!open) time = 0;
    state = playback(state, 'play');
    cancelAnimationFrame(frame);
    last = performance.now();
    frame = requestAnimationFrame(tick);
  };
  /** Shows a trip: from its start while playing, otherwise as flown. */
  const show = (trip: number) => {
    const own = segments.filter((s) => s.trip === trip);
    state = playback(state, 'pick');
    time = playing ? own[0]!.start : own.at(-1)!.start;
  };

  return {
    get finished() {
      return state === 'finished';
    },
    get playing() {
      return playing;
    },
    get trip() {
      return open ? (current?.trip ?? 0) : null;
    },
    /** Milliseconds from the first trip to the last. */
    get length() {
      return total;
    },
    /** How long the camera has to reach the next trip. */
    get move() {
      return playing ? (segments[0]?.end ?? MOVE) : MOVE;
    },
    get landed() {
      return landed;
    },
    get flying() {
      return open ? flying : null;
    },
    play,
    pause: () => stop('pause'),
    show,
    close: () => stop('close'),
  };
};

export type Replay = ReturnType<typeof createReplay>;
