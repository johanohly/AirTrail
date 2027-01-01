/** `1:33` for 93 minutes. */
export const formatDuration = (minutes: number) =>
  `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;

/** 1.55 for 93 minutes, as a number field stores it. */
export const minutesToHours = (minutes: number) =>
  Math.round((minutes / 60) * 100) / 100;

const CLOCK = /^(\d{1,5}):([0-5]\d)(?::00)?$/;
const HOURS = /^(\d{1,5})\s*h(?:rs?|ours?)?\s*/i;
const MINUTES = /^(\d{1,6})\s*(?:m(?:in(?:ute)?s?)?)?$/i;

/** The minutes in `1:33`, `1h33` or `93 min`, or null for any other text. */
export const parseDuration = (text: string): number | null => {
  const trimmed = text.trim();
  const clock = CLOCK.exec(trimmed);
  if (clock) return Number(clock[1]) * 60 + Number(clock[2]);

  // A bare number doesn't say whether it counts hours or minutes.
  if (!trimmed || /^\d+$/.test(trimmed)) return null;
  const hours = HOURS.exec(trimmed);
  const behindHours = trimmed.slice(hours?.[0].length ?? 0);
  const minutes = MINUTES.exec(behindHours);
  if (behindHours && !minutes) return null;
  if (hours && Number(minutes?.[1] ?? 0) > 59) return null;
  return Number(hours?.[1] ?? 0) * 60 + Number(minutes?.[1] ?? 0);
};
