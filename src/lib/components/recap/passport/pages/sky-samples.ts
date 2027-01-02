const noise = (seed: number) => {
  let a = (seed * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

// Sun height in degrees, then the sky low by the horizon and high up.
const RAMP: [number, string, string][] = [
  [-18, '#0a1130', '#050817'],
  [-12, '#1c2658', '#0a1233'],
  [-7, '#5a3f7d', '#1a2357'],
  [-4, '#b9557a', '#363a7c'],
  [-1, '#f0774f', '#5f5c9c'],
  [2, '#fba94f', '#7f8fc0'],
  [6, '#fbd68e', '#8db6dc'],
  [14, '#cfe6f0', '#6aa9e0'],
  [30, '#a9d6f2', '#3f8bd8'],
  [60, '#8fcbf2', '#1f6fca'],
];

const hex = (h: string) =>
  [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a: string, b: string, t: number) => {
  const x = hex(a);
  const y = hex(b);
  return `rgb(${x.map((v, i) => Math.round(v + (y[i]! - v) * t)).join(' ')})`;
};

const skyAt = (elevation: number) => {
  const e = Math.max(-18, Math.min(60, elevation));
  const i = Math.max(
    1,
    RAMP.findIndex((r) => r[0] >= e),
  );
  const a = RAMP[i - 1]!;
  const b = RAMP[i]!;
  const t = (e - a[0]) / (b[0] - a[0]);
  return { low: mix(a[1], b[1], t), high: mix(a[2], b[2], t) };
};

type Sky = { i: number; elevations: number[] };
export const samples = ({ elevations }: Sky) =>
  elevations.map((e, i) => ({ t: i / (elevations.length - 1), ...skyAt(e) }));
export const stars = (l: Sky, count: number) => {
  const r = noise(l.i + 71);
  return Array.from({ length: count }, () => {
    const t = r();
    return {
      t,
      y: r(),
      s: 0.6 + r() * 1.5,
      on: Math.max(
        0,
        Math.min(
          1,
          (-8 - l.elevations[Math.round(t * (l.elevations.length - 1))]!) / 7,
        ),
      ),
    };
  }).filter((s) => s.on > 0.05);
};
