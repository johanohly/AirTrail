const BEND = 1.72;

const TWIST = 0.44;

const GLUED = 0.6;

export const EYE = 3.3;

export type Flight = {
  leaf: number;
  rigid: boolean;
  /** 0 lying on the right, pi lying on the left. */
  angle: number;
  speed: number;
  /*
   * Which way the free edge runs ahead of the fold: 1 when it is pulled to the
   * left, -1 to the right. It trails behind once the sheet falls.
   */
  lead: number;
  /** Where along the edge it is held, 0 at the top and 1 at the bottom. */
  grip: number;
  mode: 'held' | 'fall' | 'auto' | 'peek';
  target: number;
  finger: number;
  /** How far the free edge still is from the finger that caught the sheet. */
  gap: number;
  moved: number;
  /** Where the finger took hold of a sheet lying down, and at what angle. */
  start: { x: number; angle: number } | null;
  clock: number;
  length: number;
};

export type Bend = { angle: number; bend: number; twist: number; grip: number };

export const bendOf = (f: Flight): Bend => {
  const up = Math.sin(f.angle);
  return {
    angle: f.angle,
    bend: f.rigid ? 0 : BEND * f.lead * up,
    twist: f.rigid ? 0 : TWIST * f.lead * up,
    grip: f.grip,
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

const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

/*
 * The sheets in the air. Each one follows the finger, falls to the nearer or
 * thrown side when let go, or turns by itself. Several can be up at once, and
 * any of them can be caught again on the way.
 */
export class Turner {
  flights: Flight[] = [];
  /** Leaves on the left once everything in the air has landed. */
  turned = 0;
  width = 400;
  height = 520;
  /*
   * How far across the page its edge must be to fall to the left when let go:
   * the spine for a spread, and sooner where a finger can't reach past it.
   */
  tipping = 0;

  constructor(
    /** A `marked` leaf can be told apart, so a jump never skips it. */
    readonly leaves: { rigid: boolean; marked?: boolean }[],
    turned = 0,
  ) {
    this.turned = turned;
  }

  get under() {
    if (!this.flights.length)
      return { left: this.turned - 1, right: this.turned };
    const up = this.flights.map((f) => f.leaf);
    // Sheets carried along in a jump land with the ones still in the air.
    return {
      left: Math.min(...up, this.turned) - 1,
      right: Math.max(Math.max(...up) + 1, this.turned),
    };
  }

  angleOf(leaf: number) {
    const own = this.flights.find((f) => f.leaf === leaf);
    if (own) return own.angle;
    const { left, right } = this.under;
    if (leaf <= left) return Math.PI;
    if (leaf >= right) return 0;
    // Carried along in a jump, with the sheet that lands beside it.
    const beside =
      leaf < this.turned
        ? this.flights.findLast((f) => f.leaf < leaf)
        : this.flights.find((f) => f.leaf > leaf);
    return beside?.angle ?? (leaf < this.turned ? Math.PI : 0);
  }

  /*
   * How many sheets lie on each side. One in the air counts for both, so the
   * piles grow and shrink with it instead of jumping when it lands.
   */
  get piles() {
    const left = this.leaves.reduce((n, _, i) => n + this.angleOf(i), 0);
    return {
      left: left / Math.PI,
      right: this.leaves.length - left / Math.PI,
    };
  }

  above(leaf: number) {
    const onLeft = this.angleOf(leaf) > Math.PI / 2;
    let sum = 0;
    for (let i = 0; i < this.leaves.length; i++)
      if (onLeft ? i > leaf : i < leaf) {
        const share = this.angleOf(i) / Math.PI;
        sum += onLeft ? share : 1 - share;
      }
    return sum;
  }

  private launch(leaf: number, angle: number, mode: Flight['mode']): Flight {
    const flight: Flight = {
      leaf,
      rigid: this.leaves[leaf]?.rigid ?? false,
      angle,
      speed: 0,
      lead: angle > 1 ? -1 : 1,
      grip: 0.78,
      mode,
      target: angle > 1 ? 0 : Math.PI,
      finger: 0,
      gap: 0,
      moved: 0,
      start: null,
      clock: 0,
      length: 0.82,
    };
    this.flights.push(flight);
    this.flights.sort((a, b) => a.leaf - b.leaf);
    return flight;
  }

  private edge(angle: number, lead: number, rigid: boolean) {
    const up = Math.sin(angle);
    const p = pointOf(
      { angle, bend: rigid ? 0 : BEND * lead * up, twist: 0, grip: 0 },
      1,
      0,
      this.width,
    );
    const eye = this.height * EYE;
    return (p.x * eye) / (eye - p.z);
  }

  private solve(x: number, lead: number, rigid: boolean) {
    const steps = 48;
    let from = 0;
    let to = steps;
    let high = -Infinity;
    let low = Infinity;
    for (let i = 0; i <= steps; i++) {
      const at = this.edge((Math.PI * i) / steps, lead, rigid);
      if (at > high) [high, from] = [at, i];
      if (at < low) [low, to] = [at, i];
    }
    let a = (Math.PI * from) / steps;
    let b = (Math.PI * to) / steps;
    if (x >= high) return a;
    if (x <= low) return b;
    for (let i = 0; i < 18; i++) {
      const mid = (a + b) / 2;
      if (this.edge(mid, lead, rigid) > x) a = mid;
      else b = mid;
    }
    return (a + b) / 2;
  }

  /*
   * Turns to where this many leaves are on the left, by itself. On the way it
   * shows leaves that are `ready` where it has a choice.
   */
  go(turned: number, ready: (leaf: number) => boolean = () => true) {
    const to = Math.max(0, Math.min(this.leaves.length, turned));
    if (to === this.turned && !this.flights.some((f) => f.mode !== 'fall'))
      return;
    for (const f of this.flights) {
      const target = f.leaf < to ? Math.PI : 0;
      if (f.mode === 'auto' && f.target === target) continue;
      f.mode = 'fall';
      f.target = target;
    }
    const forward = to > this.turned;
    const from = this.turned;
    const between = Array.from({ length: Math.abs(to - from) }, (_, i) =>
      forward ? from + i : from - 1 - i,
    ).filter((leaf) => !this.flights.some((f) => f.leaf === leaf));
    // A jump over many pages lets a few of them fall and carries the rest.
    const most = 5;
    const marked = between.filter((leaf) => this.leaves[leaf]!.marked);
    const rest = between.filter((leaf) => !marked.includes(leaf));
    const drawn = rest.filter(ready);
    // Fewer sheets look better than empty ones.
    const pool = drawn.length ? drawn : rest;
    const free = Math.max(0, most - marked.length);
    const some = Array.from({ length: free }, (_, n) =>
      Math.round((n * (pool.length - 1)) / Math.max(1, free - 1)),
    ).map((i) => pool[i]);
    const picked =
      between.length <= most
        ? between
        : between.filter(
            (leaf) => marked.includes(leaf) || some.includes(leaf),
          );
    picked.forEach((leaf, i) => {
      const flight = this.launch(leaf, forward ? 0 : Math.PI, 'auto');
      flight.clock = -i * 0.085;
      flight.length = flight.rigid ? 0.95 : picked.length > 1 ? 0.68 : 0.8;
    });
    this.turned = to;
  }

  jump(turned: number) {
    this.flights = [];
    this.turned = Math.max(0, Math.min(this.leaves.length, turned));
  }

  /*
   * Takes hold of a sheet: one that is already in the air, or the top one on
   * the side the finger pulls from. A sheet on its way in the same direction
   * goes on by itself when `next` allows taking the one after it, so quick
   * swipes each turn a page. After the last leaf comes the page glued to the
   * back cover: it lifts a little and never turns.
   */
  hold(
    x: number,
    grip: number,
    direction: -1 | 1,
    next = false,
  ): Flight | null {
    const leaf = direction < 0 ? this.turned : this.turned - 1;
    let flight = this.flights.findLast((f) => f.mode !== 'peek') ?? null;
    if (
      next &&
      flight &&
      flight.mode !== 'held' &&
      flight.target === (direction < 0 ? Math.PI : 0) &&
      !this.flights.some((f) => f.leaf === leaf)
    ) {
      // Nothing comes before the cover.
      if (leaf < 0) return null;
      flight = this.launch(leaf, direction < 0 ? 0 : Math.PI, 'held');
    }
    if (!flight) {
      flight = this.flights.find((f) => f.leaf === leaf) ?? null;
      if (!flight) {
        if (leaf < 0) return null;
        // One that was only peeking lies down again.
        for (const f of this.flights) this.drop(f);
        flight = this.launch(leaf, direction < 0 ? 0 : Math.PI, 'held');
      }
    }
    flight.mode = 'held';
    flight.grip = grip;
    flight.finger = x;
    flight.gap = this.edge(flight.angle, flight.lead, flight.rigid) - x;
    flight.moved = 0;
    const lying = flight.angle < 0.02 || flight.angle > Math.PI - 0.02;
    flight.start = lying
      ? { x, angle: flight.angle > 1.5 ? Math.PI : 0 }
      : null;
    return flight;
  }

  drag(flight: Flight, x: number) {
    const step = x - flight.finger;
    flight.finger = x;
    flight.moved += Math.abs(step);
    // Pulled back mid-turn, the edge leads the other way.
    const pull = 1 - Math.exp(-Math.abs(step) / (this.width * 0.16));
    flight.lead += (Math.sign(-step) - flight.lead) * pull;
    // The edge catches up with the finger over the first bit of the pull.
    flight.gap *= Math.exp(-Math.abs(step) / (this.width * 0.3));
  }

  release(flight: Flight, speed: number) {
    const thrown = Math.abs(speed) > 340;
    const glued = flight.leaf === this.leaves.length;
    const left = glued
      ? false
      : thrown
        ? speed < 0
        : this.edge(
            Math.max(0, Math.min(Math.PI, flight.angle + flight.speed * 0.12)),
            flight.lead,
            flight.rigid,
          ) <
          this.tipping * this.width;
    flight.mode = 'fall';
    flight.target = left ? Math.PI : 0;
    if (thrown && !glued)
      flight.speed = Math.max(
        -11,
        Math.min(11, (-speed / this.width) * 1.5 + flight.speed * 0.3),
      );
    this.turned = left ? flight.leaf + 1 : flight.leaf;
    // Sheets still turning the other way can't pass the one just thrown.
    for (const f of this.flights) {
      const target = f.leaf < this.turned ? Math.PI : 0;
      if (f === flight || f.mode === 'held' || f.target === target) continue;
      f.mode = 'fall';
      f.target = target;
    }
  }

  private drop(flight: Flight) {
    if (flight.mode !== 'peek') return;
    flight.target = flight.angle > Math.PI / 2 ? Math.PI : 0;
    flight.mode = 'fall';
  }

  peek(side: -1 | 1 | 0, grip = 0.8) {
    const up = this.flights[0];
    if (this.flights.length && up?.mode !== 'peek') return;
    const leaf = side > 0 ? this.turned : this.turned - 1;
    if (up && (!side || up.leaf !== leaf)) {
      this.drop(up);
      return;
    }
    if (!side || leaf < 0 || leaf >= this.leaves.length) return;
    const flight = up ?? this.launch(leaf, side > 0 ? 0 : Math.PI, 'peek');
    flight.grip += (grip - flight.grip) * 0.4;
    const lift = flight.rigid ? 0.1 : 0.19;
    flight.target = side > 0 ? lift : Math.PI - lift;
  }

  step(seconds: number) {
    const dt = Math.min(seconds, 1 / 24);
    for (const f of this.flights) {
      if (f.mode === 'held') {
        let goal = this.solve(f.finger + f.gap, f.lead, f.rigid);
        // Comes up with the first bit of the pull, not all at once.
        if (f.start) {
          const pulled = Math.abs(f.finger - f.start.x) / (this.width * 0.16);
          goal =
            f.start.angle + (goal - f.start.angle) * (1 - Math.exp(-pulled));
        }
        // Gives less and less the further it is pulled.
        if (f.leaf === this.leaves.length)
          goal = GLUED * (1 - Math.exp(-goal / GLUED));
        const before = f.angle;
        f.angle += (goal - f.angle) * (1 - Math.exp(-dt / 0.026));
        f.speed += ((f.angle - before) / dt - f.speed) * 0.4;
      } else if (f.mode === 'auto') {
        f.clock += dt;
        const t = Math.max(0, Math.min(1, f.clock / f.length));
        const back = f.target === 0;
        const before = f.angle;
        f.angle = Math.PI * (back ? 1 - ease(t) : ease(t));
        f.speed = (f.angle - before) / dt;
        // Pulled up by the edge, then falling with the edge behind.
        f.lead = (back ? -1 : 1) * (1.02 - 1.5 * t);
        if (t === 1) f.angle = f.target;
      } else {
        const stiff = f.mode === 'peek' ? 13 : 9.6;
        const pull = stiff * stiff * (f.target - f.angle);
        // Two small steps keep the spring steady when frames are late.
        for (let i = 0; i < 2; i++) {
          f.speed += ((pull - 2 * stiff * f.speed) * dt) / 2;
          f.angle += (f.speed * dt) / 2;
        }
        f.angle = Math.max(0, Math.min(Math.PI, f.angle));
        const side = f.target > 1.5 ? 1 : -1;
        const lead = f.mode === 'peek' ? -side : side * -0.35;
        f.lead += (lead - f.lead) * (1 - Math.exp(-dt * 6.5));
      }
    }
    // Sheets can't pass through each other.
    for (let i = this.flights.length - 2; i >= 0; i--) {
      const f = this.flights[i]!;
      const next = this.flights[i + 1]!;
      if (f.mode === 'held')
        next.angle = Math.max(0, Math.min(next.angle, f.angle - 0.02));
      else f.angle = Math.min(Math.PI, Math.max(f.angle, next.angle + 0.02));
    }
    this.flights = this.flights.filter(
      (f) =>
        f.mode === 'held' ||
        f.mode === 'peek' ||
        (f.mode === 'auto' && f.clock < f.length) ||
        (f.mode === 'fall' &&
          (Math.abs(f.angle - f.target) > 0.0015 || Math.abs(f.speed) > 0.05)),
    );
    return this.flights.length > 0;
  }
}
