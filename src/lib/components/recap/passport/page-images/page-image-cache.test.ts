import { describe, expect, it, vi } from 'vitest';

import { PageImageCache } from './page-image-cache.svelte';

const page = () => ({}) as HTMLCanvasElement;
const later = () => {
  let done!: (page: HTMLCanvasElement) => void;
  const promise = new Promise<HTMLCanvasElement>((resolve) => {
    done = resolve;
  });
  return { promise, done };
};
const keys = (n: number, from = 0) =>
  Array.from({ length: n }, (_, i) => String(from + i));

describe('PageImageCache', () => {
  it('draws a page once, and again after clearing', async () => {
    const draw = vi.fn(async () => page());
    const cache = new PageImageCache(draw);
    await Promise.all([cache.load('a'), cache.load('a')]);
    expect(draw).toHaveBeenCalledTimes(1);
    cache.clear();
    expect(cache.get('a')).toBeNull();
    await cache.load('a');
    expect(draw).toHaveBeenCalledTimes(2);
  });

  it('discards a page that was still being drawn for another size', async () => {
    const old = later();
    const draw = vi.fn().mockReturnValueOnce(old.promise);
    const cache = new PageImageCache(draw);
    const job = cache.load('a');
    cache.clear();
    const fresh = page();
    draw.mockResolvedValueOnce(fresh);
    await cache.load('a');
    old.done(page());
    await job;
    expect(cache.get('a')).toBe(fresh);
  });

  it('tries a failed page again and then forgets the failure', async () => {
    const draw = vi.fn().mockRejectedValueOnce(new Error('no'));
    const cache = new PageImageCache(draw);
    await cache.load('a');
    expect(cache.failed).toBe(true);
    draw.mockResolvedValueOnce(page());
    await cache.load('a');
    expect(cache.failed).toBe(false);
    expect(cache.get('a')).not.toBeNull();
  });

  it('drops far pages, but not when a turn starts during the last one', async () => {
    let turning = false;
    const cache = new PageImageCache(async (key) => {
      if (key === '39') turning = true;
      return page();
    });
    expect(await cache.prepare(keys(20), () => turning)).toBe(true);
    expect(await cache.prepare(keys(20, 20), () => turning)).toBe(false);
    expect(cache.get('0')).not.toBeNull();
    turning = false;
    expect(await cache.prepare(keys(20, 20), () => turning)).toBe(true);
    expect(cache.get('0')).toBeNull();
    expect(cache.get('39')).not.toBeNull();
  });
});
