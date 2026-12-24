import { flushSync, mount, unmount } from 'svelte';

import PassportPage from '#lib/components/recap/passport/pages/PassportPage.svelte';
import { loadOutline } from '#lib/components/recap/passport/pages/outline-data.ts';
import {
  type PassportData,
  PAGE_H,
  PAGE_W,
} from '#lib/components/recap/passport/passport-design.ts';
import type { Page } from '#lib/components/recap/passport/passport-layout.ts';

import { loadSerif } from './passport-fonts';

type Job = {
  page: Page;
  data: PassportData;
  /** Pixels. */
  width: number;
  height: number;
  h?: number;
  left?: boolean;
  share?: boolean;
};

const toImage = async (job: Job) => {
  const fonts = await loadSerif();
  if (job.page.kind === 'photo') await loadOutline('land');
  if (job.page.kind === 'countries')
    await Promise.all(job.page.cells.map((cell) => loadOutline(cell.country)));
  const target = document.createElement('div');
  const app = mount(PassportPage, {
    target,
    props: {
      page: job.page,
      data: job.data,
      h: job.h ?? PAGE_H,
      left: job.left,
      share: job.share,
    },
  });
  let text: string;
  try {
    flushSync();
    const svg = target.querySelector('svg')!;
    svg.setAttribute('width', String(job.width));
    svg.setAttribute('height', String(job.height));
    if (fonts) {
      const style = document.createElementNS(svg.namespaceURI, 'style');
      style.textContent = fonts;
      svg.prepend(style);
    }
    text = new XMLSerializer().serializeToString(svg);
  } finally {
    void unmount(app);
  }
  const url = URL.createObjectURL(
    new Blob([text], { type: 'image/svg+xml;charset=utf-8' }),
  );
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
};

export const drawFlatPage = async (job: Job) => {
  const canvas = document.createElement('canvas');
  canvas.width = job.width;
  canvas.height = job.height;
  const context = canvas.getContext('2d')!;
  context.drawImage(await toImage(job), 0, 0, job.width, job.height);
  return canvas;
};

/*
 * Draws a page as it lies in the book: with its outer corners rounded and
 * darker towards the fold. The page at rest and the page in the air are this
 * same picture, so neither can jump when one takes over from the other.
 */
export const drawBoundPage = async (job: Job) => {
  const canvas = await drawFlatPage(job);
  const context = canvas.getContext('2d')!;
  const { width: w, height: h } = canvas;
  const cloth = job.page.kind === 'cover' || job.page.kind === 'endpaper';
  const unit = w / PAGE_W;

  if (job.page.kind !== 'cover') {
    const fold = context.createLinearGradient(
      job.left ? w : 0,
      0,
      job.left ? 0 : w,
      0,
    );
    fold.addColorStop(0, 'rgba(58,42,14,.42)');
    fold.addColorStop(0.012, 'rgba(58,42,14,.26)');
    fold.addColorStop(0.05, 'rgba(58,42,14,.12)');
    fold.addColorStop(0.14, 'rgba(58,42,14,.03)');
    fold.addColorStop(0.22, 'rgba(58,42,14,0)');
    context.fillStyle = fold;
    context.fillRect(0, 0, w, h);
  }
  const outer = (cloth ? 26 : 13) * unit;
  context.globalCompositeOperation = 'destination-in';
  context.fillStyle = '#000';
  context.beginPath();
  context.roundRect(
    0,
    0,
    w,
    h,
    job.left ? [outer, 0, 0, outer] : [0, outer, outer, 0],
  );
  context.fill();
  return canvas;
};
