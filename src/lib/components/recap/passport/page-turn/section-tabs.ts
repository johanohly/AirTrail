import { PAPER, SANS } from '#lib/components/recap/passport/passport-design.ts';
import {
  type PassportLayout,
  type Section,
  SECTIONS,
} from '#lib/components/recap/passport/passport-layout.ts';

export const TAB_H = 92;
export const TAB_OUT = 30;

export const TAB_IN = 1;
const TOP = 62;
const STEP = 104;

export const TABS: Record<Section, { label: string; color: string }> = {
  photo: { label: 'Photo', color: '#8a6a1f' },
  stamps: { label: 'Stamps', color: '#ba3c20' },
  countries: { label: 'Countries', color: '#007362' },
  sky: { label: 'Sky', color: '#234baa' },
};

export type Tab = { section: Section; leaf: number; top: number };

/*
 * The tabs of a spread, each on the sheet that carries the first page of its
 * section. That can be the last page, which is glued in and never turns. In a
 * low book they move up, so that the last one stays on the page.
 */
export const sectionTabs = (book: PassportLayout, height: number): Tab[] => {
  const sections = SECTIONS.filter(
    (s) => s !== 'photo' && book.starts[s] !== undefined,
  );
  const room = height - sections.length * STEP - 8;
  const top = Math.max(8, Math.min(TOP, room));
  return sections.map((section, i) => {
    const leaf = book.leaves.findIndex(
      (l) => l.front.section === section || l.back.section === section,
    );
    return {
      section,
      leaf: leaf < 0 ? book.leaves.length : leaf,
      top: top + i * STEP,
    };
  });
};

/*
 * One face of a tab. The one lying on the page edge and the one on a sheet in
 * the air are this same picture. Its label reads from both sides.
 */
export const drawTab = (section: Section, left: boolean, scale: number) => {
  const { label, color } = TABS[section];
  const w = TAB_IN + TAB_OUT;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(TAB_H * scale);
  const context = canvas.getContext('2d')!;
  context.scale(canvas.width / w, canvas.height / TAB_H);
  context.beginPath();
  context.roundRect(0, 0, w, TAB_H, left ? [9, 0, 0, 9] : [0, 9, 9, 0]);
  context.fillStyle = color;
  context.fill();
  // Darker where it comes out from between the pages.
  const shade = context.createLinearGradient(left ? w : 0, 0, left ? 0 : w, 0);
  shade.addColorStop(0, 'rgba(0,0,0,.3)');
  shade.addColorStop(0.45, 'rgba(0,0,0,0)');
  context.fillStyle = shade;
  context.fill();
  context.translate(w / 2 + (left ? -1 : 1), TAB_H / 2);
  context.rotate(left ? -Math.PI / 2 : Math.PI / 2);
  context.fillStyle = PAPER;
  context.font = `700 12.5px ${SANS}`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(label, 0, 0.5);
  return canvas;
};
