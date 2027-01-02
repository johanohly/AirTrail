export type Label = { key: number; text: string; x: number; y: number };
export type Placed = Label & {
  left: number;
  top: number;
  width: number;
  side: number;
};

export const LABEL_HEIGHT = 20;
const LABEL_FONT = '600 11.5px "Public Sans", sans-serif';
const PAD = 7;
const GAP = 9;

let context: CanvasRenderingContext2D | null = null;
const widths = new Map<string, number>();
const widthOf = (text: string) => {
  let width = widths.get(text);
  if (width === undefined) {
    context ??= document.createElement('canvas').getContext('2d')!;
    context.font = LABEL_FONT;
    width = Math.ceil(context.measureText(text).width) + PAD * 2;
    widths.set(text, width);
  }
  return width;
};

/** Widths measured before the font arrived are wrong. */
export const forgetWidths = () => widths.clear();

const SIDES = [
  [1, 0],
  [-1, 0],
  [0, -1],
  [0, 1],
  [1, -1],
  [1, 1],
  [-1, -1],
  [-1, 1],
] as const;

type Box = [number, number, number, number];
const overlap = (a: Box, b: Box) =>
  a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

const boxOn = (label: Label, side: number, width: number): Box => {
  const [sx, sy] = SIDES[side]!;
  const gap = sy ? 5 : GAP;
  let left = label.x - width / 2;
  if (sx > 0) left = label.x + gap;
  if (sx < 0) left = label.x - gap - width;
  let top = label.y - LABEL_HEIGHT / 2;
  if (sy > 0) top = label.y + GAP - 1;
  if (sy < 0) top = label.y + 1 - GAP - LABEL_HEIGHT;
  return [left, top, left + width, top + LABEL_HEIGHT];
};

// A name must clear every dot and sit closest to its own, or it reads as
// another airport's.
const crowding = (
  label: Label,
  box: Box,
  marks: { x: number; y: number }[],
) => {
  const away = (d: { x: number; y: number }) =>
    Math.hypot(
      Math.max(box[0] - d.x, d.x - box[2], 0),
      Math.max(box[1] - d.y, d.y - box[3], 0),
    );
  const own = away(label);
  const reach = Math.max(6, own + 1);
  return Number(
    marks.some(
      (d) =>
        d.x > box[0] - reach &&
        d.x < box[2] + reach &&
        d.y > box[1] - reach &&
        d.y < box[3] + reach &&
        (overlap([d.x - 6, d.y - 6, d.x + 6, d.y + 6], box) ||
          ((d.x !== label.x || d.y !== label.y) && away(d) < own + 1)),
    ),
  );
};

/*
 * Names go in the order given and take the first free side of their airport.
 * One that fits nowhere is left out; its dot still shows. The one pointed at
 * always gets a place, and the others make room for it.
 */
export const placeLabels = (
  labels: Label[],
  around: {
    marks: { x: number; y: number }[];
    /** Points along the routes, which a name leaves visible if it can. */
    lines: { x: number; y: number }[];
    /** The part of the map no pane covers. */
    area: Box;
  },
  /** The side each name had last time, so names don't hop while panning. */
  sides: Map<number, number>,
  active: number | null = null,
): Placed[] => {
  const { area, marks, lines } = around;
  const taken: Box[] = [];
  const inside = (b: Box) =>
    b[0] > area[0] && b[1] > area[1] && b[2] < area[2] && b[3] < area[3];
  const crossings = (b: Box) =>
    lines.filter((p) => p.x > b[0] && p.x < b[2] && p.y > b[1] && p.y < b[3])
      .length;

  return labels.flatMap((label) => {
    const width = widthOf(label.text);
    const before = sides.get(label.key);
    const options = SIDES.map((_, i) => {
      const box = boxOn(label, i, width);
      return {
        i,
        box,
        crowded: crowding(label, box, marks),
        out: !inside(box),
      };
    });
    const free = options.filter(
      (o) => !o.out && !o.crowded && !taken.some((t) => overlap(t, o.box)),
    );
    const pick =
      free.find((o) => o.i === before) ??
      free
        .map((o) => ({ ...o, lines: crossings(o.box) }))
        .sort((a, b) => a.lines - b.lines)[0] ??
      (label.key === active
        ? options.toSorted(
            (a, b) => Number(a.out) - Number(b.out) || a.crowded - b.crowded,
          )[0]
        : undefined);
    if (!pick) return [];
    const { box, i } = pick;
    taken.push([box[0] - 3, box[1] - 3, box[2] + 3, box[3] + 3]);
    if (label.key !== active) sides.set(label.key, i);
    return [{ ...label, left: box[0], top: box[1], width, side: i }];
  });
};

const ANCHORS: Record<string, string> = {
  '1,0': 'left',
  '-1,0': 'right',
  '0,-1': 'bottom',
  '0,1': 'top',
  '1,-1': 'bottom-left',
  '1,1': 'top-left',
  '-1,-1': 'bottom-right',
  '-1,1': 'top-right',
};

/** The space from an airport to the far end of its name, and where it hangs. */
export const spaceOf = ({ side, width }: Placed) => {
  const [sx, sy] = SIDES[side]!;
  const gap = sy ? 5 : GAP;
  return {
    w: width + (sx ? gap + 3 : 6),
    h: LABEL_HEIGHT + (sy ? GAP + 2 : 4),
    anchor: ANCHORS[`${sx},${sy}`]!,
  };
};
