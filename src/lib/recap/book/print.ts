import { flushSync, mount, unmount } from 'svelte';

import { type BookData, PAGE_H, PAGE_W } from './art';
import { loadShape } from './geometry';
import PageArt from './PageArt.svelte';
import type { Page } from './plan';
import { loadSerif } from './serif';

type Job = {
  page: Page;
  data: BookData;
  /** Pixels. */
  width: number;
  height: number;
  h?: number;
  left?: boolean;
  share?: boolean;
};

const toImage = async (job: Job) => {
  const fonts = await loadSerif();
  if (job.page.kind === 'photo') await loadShape('land');
  if (job.page.kind === 'countries')
    await Promise.all(job.page.cells.map((cell) => loadShape(cell.country)));
  const target = document.createElement('div');
  const app = mount(PageArt, {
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

export const printFlat = async (job: Job) => {
  const canvas = document.createElement('canvas');
  canvas.width = job.width;
  canvas.height = job.height;
  const c = canvas.getContext('2d')!;
  c.drawImage(await toImage(job), 0, 0, job.width, job.height);
  return canvas;
};

/*
 * Draws a page as it lies in the book: with its outer corners rounded and
 * darker towards the fold. The page at rest and the page in the air are this
 * same picture, so neither can jump when one takes over from the other.
 */
export const printBound = async (job: Job) => {
  const canvas = await printFlat(job);
  const c = canvas.getContext('2d')!;
  const { width: w, height: h } = canvas;
  const cloth = job.page.kind === 'cover' || job.page.kind === 'endpaper';
  const unit = w / PAGE_W;

  if (job.page.kind !== 'cover') {
    const fold = c.createLinearGradient(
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
    c.fillStyle = fold;
    c.fillRect(0, 0, w, h);
  }
  const outer = (cloth ? 26 : 13) * unit;
  c.globalCompositeOperation = 'destination-in';
  c.fillStyle = '#000';
  c.beginPath();
  c.roundRect(
    0,
    0,
    w,
    h,
    job.left ? [outer, 0, 0, outer] : [0, outer, outer, 0],
  );
  c.fill();
  return canvas;
};
