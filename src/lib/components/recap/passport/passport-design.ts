import type { Preferences } from '#lib/zod/user.ts';

import type { PassportYear } from './passport-year';

export const PLANE =
  'M0 -15 Q2 -15 2 -10 L2 -4 L14 4 L14 7 L2 3 L2 10 L6 14 L6 15 L0 13 L-6 15 L-6 14 L-2 10 L-2 3 L-14 7 L-14 4 L-2 -4 L-2 -10 Q-2 -15 0 -15';

// The pages are drawn to an image, which the page's web fonts don't reach.
// `passport-fonts.ts` stands in for Georgia where it is missing. The other two have
// relatives with the same widths on every system.
export const SERIF = 'Georgia, serif';
export const MONO = 'Menlo, Consolas, monospace';
export const SANS = 'Arial, Helvetica, sans-serif';

export const PAPER = '#fff6df';
export const INK = '#173e38';
export const RED = '#ba3c20';
export const GOLD = '#f3d9a2';
export const INKS = [
  '#007362',
  '#ba3c20',
  '#234baa',
  '#844023',
  '#753b8d',
  '#076481',
];

export const PAGE_W = 540;
export const PAGE_H = 705;
/** How far the cover reaches past the pages, on screen. */
export const COVER_OVERHANG = 6;

export type PassportData = {
  year: PassportYear;
  distanceUnit: Preferences['distanceUnit'];
  distance: (km: number) => string;
  /** First page number of each section. */
  contents: { title: string; no: number }[];
  /** The year isn't over yet. */
  soFar?: boolean;
};

export type Box = { x: number; y: number; w: number; h: number };
