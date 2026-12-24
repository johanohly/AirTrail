import type { TurningPage } from './page-turn-physics';

type PageSize = { width: number; height: number };
const BEND = 1.72;

const TWIST = 0.44;

export const EYE = 3.3;

export type Bend = { angle: number; bend: number; twist: number; grip: number };

export const bendOf = (page: TurningPage): Bend => {
  const lift = Math.sin(page.angle);
  return {
    angle: page.angle,
    bend: page.rigid ? 0 : BEND * page.lead * lift,
    twist: page.rigid ? 0 : TWIST * page.lead * lift,
    grip: page.grip,
  };
};

/*
 * A point of the sheet: `s` from the fold to the free edge, `v` from the top to
 * the bottom. The sheet is an arc that starts at the fold. The shader does the
 * same.
 */
export const pointOf = (b: Bend, s: number, v: number, w: number) => {
  const angle = b.angle + b.twist * (v - b.grip) * (b.grip > 0.5 ? 1 : -1);
  const from = angle - b.bend / 2;
  if (Math.abs(b.bend) < 1e-3)
    return { x: s * w * Math.cos(angle), z: s * w * Math.sin(angle) };
  const to = from + b.bend * s;
  return {
    x: (w * (Math.sin(to) - Math.sin(from))) / b.bend,
    z: (w * (Math.cos(from) - Math.cos(to))) / b.bend,
  };
};

export const edgePosition = (
  size: PageSize,
  angle: number,
  lead: number,
  rigid: boolean,
) => {
  const lift = Math.sin(angle);
  const p = pointOf(
    { angle, bend: rigid ? 0 : BEND * lead * lift, twist: 0, grip: 0 },
    1,
    0,
    size.width,
  );
  const eye = size.height * EYE;
  return (p.x * eye) / (eye - p.z);
};

export const angleAt = (
  size: PageSize,
  x: number,
  lead: number,
  rigid: boolean,
) => {
  const steps = 48;
  let from = 0;
  let to = steps;
  let high = -Infinity;
  let low = Infinity;
  for (let i = 0; i <= steps; i++) {
    const position = edgePosition(size, (Math.PI * i) / steps, lead, rigid);
    if (position > high) [high, from] = [position, i];
    if (position < low) [low, to] = [position, i];
  }
  let a = (Math.PI * from) / steps;
  let b = (Math.PI * to) / steps;
  if (x >= high) return a;
  if (x <= low) return b;
  for (let i = 0; i < 18; i++) {
    const mid = (a + b) / 2;
    if (edgePosition(size, mid, lead, rigid) > x) a = mid;
    else b = mid;
  }
  return (a + b) / 2;
};
