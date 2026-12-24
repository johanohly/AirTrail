import type { MapPaint } from './paint';

export const W = 1080;

export type Look = 'blue' | 'light' | 'dark';

export type LookColors = MapPaint & {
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

export type Card = {
  c: CanvasRenderingContext2D;
  H: number;
  colors: LookColors;
  /** Image pixels per map pixel. */
  k: number;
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
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  color: string,
) => {
  c.save();
  c.translate(x, y - size * 0.86);
  c.scale(size / 24, size / 24);
  c.strokeStyle = color;
  c.lineWidth = 2.1;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  for (const d of TOWER) c.stroke(new Path2D(d));
  c.restore();
  c.font = font(700, size * 0.95);
  c.letterSpacing = `${-size * 0.025}px`;
  c.textAlign = 'left';
  c.fillStyle = color;
  c.fillText('AirTrail', x + size * 1.12, y);
  c.letterSpacing = '0px';
};

const drawMarks = ({ c, k, marks, colors, known, twoTone }: Card) => {
  const dot = (x: number, y: number, r: number, fill: string) => {
    c.beginPath();
    c.arc(x * k, y * k, r * k, 0, 7);
    c.fillStyle = fill;
    c.fill();
  };
  for (const d of known) {
    dot(d.x, d.y, 3.6, colors.route);
    dot(d.x, d.y, 2, colors.water);
  }
  for (const d of marks.dots) {
    dot(d.x, d.y, 6, colors.water);
    dot(d.x, d.y, 4.6, colors.fresh);
  }
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.font = font(700, 11.5 * k);
  c.lineJoin = 'round';
  for (const l of marks.labels) {
    const x = (l.left + l.width / 2) * k;
    const y = (l.top + 10.5) * k;
    c.lineWidth = (twoTone ? 4 : 1.4) * k;
    c.strokeStyle = colors.water;
    c.globalAlpha = twoTone ? 1 : 0.65;
    c.strokeText(l.text, x, y);
    c.globalAlpha = 1;
    c.fillStyle = colors.ink;
    c.fillText(l.text, x, y);
  }
  c.textBaseline = 'alphabetic';
};

const credit = ({ c, H, colors, credit }: Card) => {
  c.font = font(400, 21);
  c.textAlign = 'right';
  c.fillStyle = colors.soft;
  const lines = [''];
  for (const word of credit.split(' ')) {
    const line = [lines.at(-1), word].filter(Boolean).join(' ');
    if (c.measureText(line).width > W - 112) lines.push(word);
    else lines[lines.length - 1] = line;
  }
  lines.forEach((line, i) =>
    c.fillText(line, W - 56, H - 38 - (lines.length - 1 - i) * 25, W - 112),
  );
};

const statLine = ({ c, colors, stats }: Card, y: number) => {
  const size = 52;
  const parts = stats.map(([value, label]) => {
    c.font = font(700, size);
    c.letterSpacing = `${-size * 0.025}px`;
    const w = c.measureText(value).width;
    c.font = font(500, size * 0.6);
    c.letterSpacing = '0px';
    return { value, label, w, all: w + 12 + c.measureText(label).width };
  });
  const total = parts.reduce((n, p) => n + p.all, 0);
  const scale = Math.min(1, (W - 112 - 40 * (parts.length - 1)) / total);
  const gap = ((W - 112) / scale - total) / Math.max(1, parts.length - 1);
  c.save();
  c.translate(56, y);
  c.scale(scale, scale);
  c.translate(-56, -y);
  let x = 56;
  c.textAlign = 'left';
  for (const p of parts) {
    c.font = font(700, size);
    c.letterSpacing = `${-size * 0.025}px`;
    c.fillStyle = colors.ink;
    c.fillText(p.value, x, y);
    c.font = font(500, size * 0.6);
    c.letterSpacing = '0px';
    c.fillStyle = colors.soft;
    c.fillText(p.label, x + p.w + 12, y);
    x += p.all + gap;
  }
  c.restore();
};

/** The year at full width, standing on the bottom of the map. */
export const bigYear = (card: Card) => {
  const { c, H, colors, year, fresh } = card;

  const size = 452;
  const foot = H - 190;
  const fade = c.createLinearGradient(0, foot - 440, 0, foot - 180);
  fade.addColorStop(0, `${colors.water}00`);
  fade.addColorStop(1, colors.water);
  c.fillStyle = fade;
  c.fillRect(0, foot - 440, W, H);
  drawMarks(card);
  c.font = font(700, size);
  c.letterSpacing = `${-size * 0.055}px`;
  c.textAlign = 'left';
  const natural = c.measureText(year).width - size * -0.055;
  c.save();
  c.translate(48, foot);
  c.scale((W - 104) / natural, (W - 104) / natural);
  c.fillStyle = colors.ink;
  c.fillText(year, 0, 0);
  c.restore();
  c.letterSpacing = '0px';
  statLine(card, H - 98);
  if (card.credit) credit(card);
  brand(c, 54, 96, 50, colors.ink);
  if (fresh) {
    const text = `${fresh} new ${fresh === 1 ? 'airport' : 'airports'}`;
    c.font = font(700, 36);
    c.textAlign = 'right';
    c.fillStyle = colors.ink;
    c.fillText(text, W - 56, 94);
    c.beginPath();
    c.arc(W - 56 - c.measureText(text).width - 28, 82, 13, 0, 7);
    c.fillStyle = colors.fresh;
    c.fill();
  }
};
