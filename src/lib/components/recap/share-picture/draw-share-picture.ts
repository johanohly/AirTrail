import type { MapPaint } from './basemap-colors';

export const PICTURE_WIDTH = 1080;

export type Look = 'blue' | 'light' | 'dark';

type LookColors = MapPaint & {
  ink: string;
  soft: string;
  fresh: string;
};

export const LOOKS: Record<Look, LookColors> = {
  blue: {
    brightness: [0, 1],
    tint: 0.68,
    land: '#4a86f7',
    water: '#1f59dc',
    border: 'rgba(255,255,255,0.28)',
    text: 'rgba(255,255,255,0.62)',
    route: '#ffffff',
    ink: '#ffffff',
    soft: 'rgba(255,255,255,0.8)',
    fresh: '#6ef7c0',
  },
  light: {
    brightness: [0.62, 1],
    tint: 0,
    land: '#ffffff',
    water: '#dce5ee',
    border: 'rgba(15,23,42,0.16)',
    text: 'rgba(15,23,42,0.45)',
    route: '#2f6fee',
    ink: '#0b1220',
    soft: '#516077',
    fresh: '#10b981',
  },
  dark: {
    brightness: [0, 0.48],
    tint: 0,
    land: '#1d2129',
    water: '#0c0e13',
    border: 'rgba(255,255,255,0.14)',
    text: 'rgba(255,255,255,0.42)',
    route: '#5c9bff',
    ink: '#ffffff',
    soft: '#a3acba',
    fresh: '#34d399',
  },
};

export type Marks = {
  dots: { key: number; x: number; y: number }[];
  labels: {
    key: number;
    text: string;
    x: number;
    y: number;
    left: number;
    top: number;
    width: number;
  }[];
};

export type PictureDrawing = {
  context: CanvasRenderingContext2D;
  height: number;
  colors: LookColors;
  /** Image pixels per map pixel. */
  scale: number;
  marks: Marks;
  year: string;
  stats: [string, string][];
  fresh: number;
  known: { x: number; y: number }[];
  credit: string;
  twoTone: boolean;
};

const font = (weight: number, size: number) =>
  `${weight} ${size}px "Public Sans", sans-serif`;

const TOWER = [
  'M18.2 12.27 20 6H4l1.8 6.27a1 1 0 0 0 .95.73h10.5a1 1 0 0 0 .96-.73Z',
  'M8 13v9M16 22v-9M9 6l1 7M15 6l-1 7M12 6V2M13 2h-2',
];

const brand = (
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  color: string,
) => {
  context.save();
  context.translate(x, y - size * 0.86);
  context.scale(size / 24, size / 24);
  context.strokeStyle = color;
  context.lineWidth = 2.1;
  context.lineCap = 'round';
  context.lineJoin = 'round';
  for (const path of TOWER) context.stroke(new Path2D(path));
  context.restore();
  context.font = font(700, size * 0.95);
  context.letterSpacing = `${-size * 0.025}px`;
  context.textAlign = 'left';
  context.fillStyle = color;
  context.fillText('AirTrail', x + size * 1.12, y);
  context.letterSpacing = '0px';
};

const drawMarks = ({
  context,
  scale,
  marks,
  colors,
  known,
  twoTone,
}: PictureDrawing) => {
  const dot = (x: number, y: number, r: number, fill: string) => {
    context.beginPath();
    context.arc(x * scale, y * scale, r * scale, 0, 7);
    context.fillStyle = fill;
    context.fill();
  };
  for (const point of known) {
    dot(point.x, point.y, 3.6, colors.route);
    dot(point.x, point.y, 2, colors.water);
  }
  for (const point of marks.dots) {
    dot(point.x, point.y, 6, colors.water);
    dot(point.x, point.y, 4.6, colors.fresh);
  }
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.font = font(700, 11.5 * scale);
  context.lineJoin = 'round';
  for (const label of marks.labels) {
    const x = (label.left + label.width / 2) * scale;
    const y = (label.top + 10.5) * scale;
    context.lineWidth = (twoTone ? 4 : 1.4) * scale;
    context.strokeStyle = colors.water;
    context.globalAlpha = twoTone ? 1 : 0.65;
    context.strokeText(label.text, x, y);
    context.globalAlpha = 1;
    context.fillStyle = colors.ink;
    context.fillText(label.text, x, y);
  }
  context.textBaseline = 'alphabetic';
};

const credit = ({ context, height, colors, credit }: PictureDrawing) => {
  context.font = font(400, 21);
  context.textAlign = 'right';
  context.fillStyle = colors.soft;
  const lines = [''];
  for (const word of credit.split(' ')) {
    const line = [lines.at(-1), word].filter(Boolean).join(' ');
    if (context.measureText(line).width > PICTURE_WIDTH - 112) lines.push(word);
    else lines[lines.length - 1] = line;
  }
  lines.forEach((line, i) =>
    context.fillText(
      line,
      PICTURE_WIDTH - 56,
      height - 38 - (lines.length - 1 - i) * 25,
      PICTURE_WIDTH - 112,
    ),
  );
};

const statLine = ({ context, colors, stats }: PictureDrawing, y: number) => {
  const size = 52;
  const parts = stats.map(([value, label]) => {
    context.font = font(700, size);
    context.letterSpacing = `${-size * 0.025}px`;
    const w = context.measureText(value).width;
    context.font = font(500, size * 0.6);
    context.letterSpacing = '0px';
    return { value, label, w, all: w + 12 + context.measureText(label).width };
  });
  const total = parts.reduce((n, part) => n + part.all, 0);
  const scale = Math.min(
    1,
    (PICTURE_WIDTH - 112 - 40 * (parts.length - 1)) / total,
  );
  const gap =
    ((PICTURE_WIDTH - 112) / scale - total) / Math.max(1, parts.length - 1);
  context.save();
  context.translate(56, y);
  context.scale(scale, scale);
  context.translate(-56, -y);
  let x = 56;
  context.textAlign = 'left';
  for (const part of parts) {
    context.font = font(700, size);
    context.letterSpacing = `${-size * 0.025}px`;
    context.fillStyle = colors.ink;
    context.fillText(part.value, x, y);
    context.font = font(500, size * 0.6);
    context.letterSpacing = '0px';
    context.fillStyle = colors.soft;
    context.fillText(part.label, x + part.w + 12, y);
    x += part.all + gap;
  }
  context.restore();
};

/** The year at full width, standing on the bottom of the map. */
export const drawSharePicture = (card: PictureDrawing) => {
  const { context, height, colors, year, fresh } = card;

  const size = 452;
  const foot = height - 190;
  const fade = context.createLinearGradient(0, foot - 440, 0, foot - 180);
  fade.addColorStop(0, `${colors.water}00`);
  fade.addColorStop(1, colors.water);
  context.fillStyle = fade;
  context.fillRect(0, foot - 440, PICTURE_WIDTH, height);
  drawMarks(card);
  context.font = font(700, size);
  context.letterSpacing = `${-size * 0.055}px`;
  context.textAlign = 'left';
  const natural = context.measureText(year).width - size * -0.055;
  context.save();
  context.translate(48, foot);
  context.scale(
    (PICTURE_WIDTH - 104) / natural,
    (PICTURE_WIDTH - 104) / natural,
  );
  context.fillStyle = colors.ink;
  context.fillText(year, 0, 0);
  context.restore();
  context.letterSpacing = '0px';
  statLine(card, height - 98);
  if (card.credit) credit(card);
  brand(context, 54, 96, 50, colors.ink);
  if (fresh) {
    const text = `${fresh} new ${fresh === 1 ? 'airport' : 'airports'}`;
    context.font = font(700, 36);
    context.textAlign = 'right';
    context.fillStyle = colors.ink;
    context.fillText(text, PICTURE_WIDTH - 56, 94);
    context.beginPath();
    context.arc(
      PICTURE_WIDTH - 56 - context.measureText(text).width - 28,
      82,
      13,
      0,
      7,
    );
    context.fillStyle = colors.fresh;
    context.fill();
  }
};
