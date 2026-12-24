import { describe, expect, it, vi } from 'vitest';

import { Prints } from './prints.svelte';

const page = () => ({}) as HTMLCanvasElement;
const later = () => {
  let done!: (page: HTMLCanvasElement) => void;
  const promise = new Promise<HTMLCanvasElement>((r) => (done = r));
  return { promise, done };
};
const keys = (n: number, from = 0) =>
  Array.from({ length: n }, (_, i) => String(from + i));

describe('Prints', () => {
  it('draws a page once, and again after clearing', async () => {
    const draw = vi.fn(async () => page());
    const prints = new Prints(draw);
    await Promise.all([prints.print('a'), prints.print('a')]);
    expect(draw).toHaveBeenCalledTimes(1);
    prints.clear();
    expect(prints.get('a')).toBeNull();
    await prints.print('a');
    expect(draw).toHaveBeenCalledTimes(2);
  });

  it('discards a page that was still being drawn for another size', async () => {
    const old = later();
    const draw = vi.fn().mockReturnValueOnce(old.promise);
    const prints = new Prints(draw);
    const job = prints.print('a');
    prints.clear();
    const fresh = page();
    draw.mockResolvedValueOnce(fresh);
    await prints.print('a');
    old.done(page());
    await job;
    expect(prints.get('a')).toBe(fresh);
  });

  it('tries a failed page again and then forgets the failure', async () => {
    const draw = vi.fn().mockRejectedValueOnce(new Error('no'));
    const prints = new Prints(draw);
    await prints.print('a');
    expect(prints.failed).toBe(true);
    draw.mockResolvedValueOnce(page());
    await prints.print('a');
    expect(prints.failed).toBe(false);
    expect(prints.get('a')).not.toBeNull();
  });

  it('drops far pages, but not when a turn starts during the last one', async () => {
    let turning = false;
    const prints = new Prints(async (key) => {
      if (key === '39') turning = true;
      return page();
    });
    expect(await prints.prepare(keys(20), () => turning)).toBe(true);
    expect(await prints.prepare(keys(20, 20), () => turning)).toBe(false);
    expect(prints.get('0')).not.toBeNull();
    turning = false;
    expect(await prints.prepare(keys(20, 20), () => turning)).toBe(true);
    expect(prints.get('0')).toBeNull();
    expect(prints.get('39')).not.toBeNull();
  });
});
