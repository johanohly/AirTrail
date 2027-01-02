import { describe, expect, it } from 'vitest';

import { edgePosition } from './page-geometry';
import { PageTurnPhysics } from './page-turn-physics';

const book = (n = 6, turned = 2) => {
  const t = new PageTurnPhysics(
    Array.from({ length: n }, (_, i) => ({ rigid: i === 0 })),
    turned,
  );
  t.width = 400;
  t.height = 520;
  return t;
};
const settle = (t: PageTurnPhysics) => {
  let n = 0;
  while (t.step(1 / 60)) if (++n > 600) throw new Error('never settles');
  return n / 60;
};
const pull = (t: PageTurnPhysics, from: number, to: number, frames = 30) => {
  const f = t.hold(from, 0.8, to < from ? -1 : 1)!;
  for (let i = 1; i <= frames; i++) {
    t.drag(f, from + ((to - from) * i) / frames);
    t.step(1 / 60);
  }
  return f;
};

describe('PageTurnPhysics', () => {
  it('turns a page that is pulled over the middle', () => {
    const t = book();
    t.release(pull(t, 380, -260), 0);
    expect(t.turned).toBe(3);
    expect(settle(t)).toBeLessThan(1);
    expect(t.under).toEqual({ left: 2, right: 3 });
  });

  it('lets a page fall back that was not pulled far', () => {
    const t = book();
    t.release(pull(t, 380, 250), 0);
    settle(t);
    expect(t.turned).toBe(2);
  });

  it('turns a single page let go near the spine, and not before', () => {
    const near = book();
    near.tipping = 0.45;
    near.release(pull(near, 380, 90, 60), 0);
    settle(near);
    expect(near.turned).toBe(3);

    const far = book();
    far.tipping = 0.45;
    far.release(pull(far, 380, 270, 60), 0);
    settle(far);
    expect(far.turned).toBe(2);
  });

  it('turns a page that is flicked, however short', () => {
    const t = book();
    t.release(pull(t, 380, 320, 5), -900);
    settle(t);
    expect(t.turned).toBe(3);
  });

  it('takes a page back when the pull reverses', () => {
    const t = book();
    const f = pull(t, 380, -200);
    for (let x = -200; x <= 330; x += 20) {
      t.drag(f, x);
      t.step(1 / 60);
    }
    expect(f.lead).toBeLessThan(0);
    t.release(f, 100);
    settle(t);
    expect(t.turned).toBe(2);
  });

  it('keeps the edge under the finger', () => {
    const t = book();
    const f = pull(t, 390, 40, 60);
    for (let i = 0; i < 30; i++) t.step(1 / 60);
    const edge = edgePosition(t, f.angle, f.lead, false);
    expect(Math.abs(edge - 40)).toBeLessThan(8);
  });

  it('can catch a page that is turning by itself', () => {
    const t = book();
    t.turnTo(3);
    for (let i = 0; i < 20; i++) t.step(1 / 60);
    const f = t.hold(0, 0.5, 1)!;
    expect(f.leaf).toBe(2);
    t.drag(f, 380);
    t.release(f, 800);
    settle(t);
    expect(t.turned).toBe(2);
  });

  it('turns the next page when swiped while one still falls that way', () => {
    const t = book(6, 0);
    t.turnTo(1);
    for (let i = 0; i < 12; i++) t.step(1 / 60);
    const f = t.hold(330, 0.8, -1, true)!;
    expect(f.leaf).toBe(1);
    t.drag(f, 200);
    t.release(f, -900);
    settle(t);
    expect(t.turned).toBe(2);

    t.turnTo(1);
    for (let i = 0; i < 12; i++) t.step(1 / 60);
    const back = t.hold(80, 0.8, 1, true)!;
    expect(back.leaf).toBe(0);
    for (let x = 80; x < 380; x += 30) {
      t.drag(back, x);
      t.step(1 / 60);
      const angles = t.turningPages.map((g) => g.angle);
      expect([...angles].sort((a, b) => b - a)).toEqual(angles);
    }
    t.release(back, 900);
    settle(t);
    expect(t.turned).toBe(0);
  });

  it('comes up with the pull, and lies flat again where it began', () => {
    const t = book();
    const f = t.hold(380, 0.8, -1)!;
    const at = (x: number) => {
      t.drag(f, x);
      for (let i = 0; i < 40; i++) t.step(1 / 60);
      return f.angle;
    };
    const angles = [372, 360, 330, 260, 100].map(at);
    expect(angles[0]).toBeLessThan(0.2);
    expect([...angles].sort((a, b) => a - b)).toEqual(angles);
    expect(at(380)).toBeLessThan(0.01);
  });

  it('lifts the last page a little, and never the one before it', () => {
    for (const falling of [true, false]) {
      const t = book(3, 2);
      t.turnTo(3);
      for (let i = 0; i < (falling ? 12 : 90); i++) t.step(1 / 60);
      const f = t.hold(330, 0.8, -1, true)!;
      expect(f.leaf).toBe(3);
      let before = t.angleOf(2);
      for (let x = 330; x > -300; x -= 15) {
        t.drag(f, x);
        t.step(1 / 60);
        expect(t.angleOf(2)).toBeGreaterThanOrEqual(before);
        before = t.angleOf(2);
        expect(t.angleOf(3)).toBeLessThan(0.7);
      }
      expect(t.angleOf(3)).toBeGreaterThan(0.3);
      expect(t.under).toEqual({ left: 2, right: 4 });
      t.release(f, -1500);
      settle(t);
      expect(t.turned).toBe(3);
      expect(t.angleOf(3)).toBe(0);
    }
  });

  it('turns back from the last page while it lies down again', () => {
    const t = book(3, 3);
    t.release(pull(t, 380, 60), 0);
    const f = t.hold(-300, 0.8, 1, true)!;
    expect(f.leaf).toBe(2);
    t.drag(f, 200);
    t.release(f, 900);
    settle(t);
    expect(t.turned).toBe(2);
  });

  it('leaves the cover alone when swiped again while it closes', () => {
    const t = book(6, 1);
    t.turnTo(0);
    for (let i = 0; i < 12; i++) t.step(1 / 60);
    expect(t.hold(60, 0.8, 1, true)).toBeNull();
    settle(t);
    expect(t.turned).toBe(0);
  });

  it('jumps far with a few pages in the air, in order', () => {
    const t = book(30, 1);
    t.turnTo(25);
    expect(t.turningPages).toHaveLength(5);
    expect(t.under).toEqual({ left: 0, right: 25 });
    for (let i = 0; i < 200; i++) {
      if (!t.step(1 / 60)) break;
      const angles = t.turningPages.map((f) => f.angle);
      expect([...angles].sort((a, b) => b - a)).toEqual(angles);
    }
    expect(t.turningPages).toEqual([]);
    expect(t.turned).toBe(25);
  });

  it('never skips a marked sheet in a jump', () => {
    const t = new PageTurnPhysics(
      Array.from({ length: 30 }, (_, i) => ({ rigid: !i, marked: i === 13 })),
      1,
    );
    t.turnTo(25);
    expect(t.turningPages.map((f) => f.leaf)).toContain(13);
    expect(t.turningPages).toHaveLength(5);
  });

  it('keeps the piles and the sheets at rest from jumping', () => {
    const same = (t: PageTurnPhysics) => {
      const { left, right } = t.piles;
      return [left, right, t.above(1), t.above(12), t.above(28)];
    };
    const smooth = (t: PageTurnPhysics, act: (frame: number) => void) => {
      let before = same(t);
      for (let i = 0; i < 160; i++) {
        act(i);
        t.step(1 / 120);
        const now = same(t);
        // The fastest sheets of a jump move the pile by a part of a sheet each.
        const most = Math.max(1, t.turningPages.length) * 6;
        now.forEach((n, k) => {
          if (k < 2 || !t.turningPages.length)
            expect(Math.abs(n - before[k]!)).toBeLessThan(most);
        });
        before = now;
      }
    };
    const one = book(30, 10);
    const [l, r] = same(one);
    one.peek(1);
    expect(same(one)[0]).toBeCloseTo(l!, 5);
    expect(same(one)[1]).toBeCloseTo(r!, 5);
    smooth(one, (i) => i === 40 && one.peek(0));
    expect(same(one)[0]).toBeCloseTo(l!, 5);

    const far = book(30, 2);
    far.turnTo(20);
    smooth(far, () => {});
    expect(far.piles.left).toBeCloseTo(20, 5);
    expect(far.above(12)).toBeCloseTo(7, 5);
  });

  it('leaves a sheet on its side until it is turned over', () => {
    const t = book(6, 3);
    t.peek(-1);
    for (let i = 0; i < 40; i++) t.step(1 / 60);
    expect(t.turned).toBe(3);
    expect(t.angleOf(2)).toBeGreaterThan(Math.PI * 0.9);
    expect(t.above(1)).toBeGreaterThan(0.9);

    const f = pull(t, -380, 300);
    expect(f.leaf).toBe(2);
    t.release(f, 0);
    settle(t);
    expect(t.angleOf(2)).toBe(0);
    expect(t.above(1)).toBe(0);
  });

  it('turns every sheet the way of one thrown back in a jump', () => {
    const t = book(12, 8);
    t.turnTo(3);
    for (let i = 0; i < 14; i++) t.step(1 / 60);
    const f = t.hold(200, 0.5, -1)!;
    t.drag(f, 100);
    t.release(f, -900);
    settle(t);
    for (let leaf = 0; leaf < 12; leaf++)
      expect(t.angleOf(leaf)).toBe(leaf < t.turned ? Math.PI : 0);
  });

  it('has nothing to turn before the cover', () => {
    expect(book(6, 0).hold(300, 0.5, 1)).toBeNull();
  });
});
