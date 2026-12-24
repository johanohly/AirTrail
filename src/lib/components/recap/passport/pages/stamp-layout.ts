import type { Box } from '#lib/components/recap/passport/passport-design.ts';

export const stampPositions = (n: number, b: Box) => {
  const cols = n < 3 ? 1 : 2;
  const rows = Math.ceil(n / cols);
  const cell = Math.min(b.h / rows, n < 3 ? 280 : 200);
  const w = b.w / cols;
  const scale = Math.min((w - 26) / 208, (cell - 40) / 128, 1.85);
  const top = b.y + (b.h - cell * rows) / 2;
  return Array.from({ length: n }, (_, i) => {
    const row = Math.floor(i / cols);
    const alone = cols === 2 && i === n - 1 && n % 2 === 1;
    return {
      x: b.x + (alone ? b.w / 2 : w * ((i % cols) + 0.5)),
      y: top + cell * (row + 0.5) - 12,
      scale,
      w: 208 * scale,
      h: 128 * scale + 34,
    };
  });
};

export const stampBox = (h: number): Box => ({
  x: 30,
  y: 72,
  w: 480,
  h: h - 130,
});
