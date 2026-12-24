import { PAPER, SANS } from './art';
import { type Book, type Section, SECTIONS } from './plan';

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
export const tabsOf = (book: Book, height: number): Tab[] => {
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
export const printTab = (section: Section, left: boolean, scale: number) => {
  const { label, color } = TABS[section];
  const w = TAB_IN + TAB_OUT;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(TAB_H * scale);
  const c = canvas.getContext('2d')!;
  c.scale(canvas.width / w, canvas.height / TAB_H);
  c.beginPath();
  c.roundRect(0, 0, w, TAB_H, left ? [9, 0, 0, 9] : [0, 9, 9, 0]);
  c.fillStyle = color;
  c.fill();
  // Darker where it comes out from between the pages.
  const shade = c.createLinearGradient(left ? w : 0, 0, left ? 0 : w, 0);
  shade.addColorStop(0, 'rgba(0,0,0,.3)');
  shade.addColorStop(0.45, 'rgba(0,0,0,0)');
  c.fillStyle = shade;
  c.fill();
  c.translate(w / 2 + (left ? -1 : 1), TAB_H / 2);
  c.rotate(left ? -Math.PI / 2 : Math.PI / 2);
  c.fillStyle = PAPER;
  c.font = `700 12.5px ${SANS}`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(label, 0, 0.5);
  return canvas;
};
