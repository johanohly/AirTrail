import { edgePosition, angleAt } from './page-geometry';

const GLUED = 0.6;
export type TurningPage = {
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

const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

/*
 * The sheets in the air. Each one follows the finger, falls to the nearer or
 * thrown side when let go, or turns by itself. Several can be up at once, and
 * any of them can be caught again on the way.
 */
export class PageTurnPhysics {
  turningPages: TurningPage[] = [];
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
    if (!this.turningPages.length)
      return { left: this.turned - 1, right: this.turned };
    const movingLeaves = this.turningPages.map((sheet) => sheet.leaf);
    // Sheets carried along in a jump land with the ones still in the air.
    return {
      left: Math.min(...movingLeaves, this.turned) - 1,
      right: Math.max(Math.max(...movingLeaves) + 1, this.turned),
    };
  }

  angleOf(leaf: number) {
    const own = this.turningPages.find((sheet) => sheet.leaf === leaf);
    if (own) return own.angle;
    const { left, right } = this.under;
    if (leaf <= left) return Math.PI;
    if (leaf >= right) return 0;
    // Carried along in a jump, with the sheet that lands beside it.
    const beside =
      leaf < this.turned
        ? this.turningPages.findLast((sheet) => sheet.leaf < leaf)
        : this.turningPages.find((sheet) => sheet.leaf > leaf);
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

  private startTurn(
    leaf: number,
    angle: number,
    mode: TurningPage['mode'],
  ): TurningPage {
    const page: TurningPage = {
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
    this.turningPages.push(page);
    this.turningPages.sort((a, b) => a.leaf - b.leaf);
    return page;
  }

  private pagesToTurn(to: number, ready: (leaf: number) => boolean) {
    const forward = to > this.turned;
    const from = this.turned;
    const between = Array.from({ length: Math.abs(to - from) }, (_, i) =>
      forward ? from + i : from - 1 - i,
    ).filter((leaf) => !this.turningPages.some((sheet) => sheet.leaf === leaf));
    // A jump over many pages lets a few of them fall and carries the rest.
    const most = 5;
    const marked = between.filter((leaf) => this.leaves[leaf]!.marked);
    const unmarked = between.filter((leaf) => !marked.includes(leaf));
    const drawn = unmarked.filter(ready);
    // Fewer sheets look better than empty ones.
    const pool = drawn.length ? drawn : unmarked;
    const free = Math.max(0, most - marked.length);
    const sampled = new Set(
      Array.from({ length: free }, (_, n) =>
        Math.round((n * (pool.length - 1)) / Math.max(1, free - 1)),
      ).map((i) => pool[i]),
    );
    return between.length <= most
      ? between
      : between.filter((leaf) => marked.includes(leaf) || sampled.has(leaf));
  }

  /*
   * Turns to where this many leaves are on the left, by itself. On the way it
   * shows leaves that are `ready` where it has a choice.
   */
  turnTo(turned: number, ready: (leaf: number) => boolean = () => true) {
    const to = Math.max(0, Math.min(this.leaves.length, turned));
    if (
      to === this.turned &&
      !this.turningPages.some((sheet) => sheet.mode !== 'fall')
    )
      return;
    for (const sheet of this.turningPages) {
      const target = sheet.leaf < to ? Math.PI : 0;
      if (sheet.mode === 'auto' && sheet.target === target) continue;
      sheet.mode = 'fall';
      sheet.target = target;
    }
    const forward = to > this.turned;
    const picked = this.pagesToTurn(to, ready);
    const duration = picked.length > 1 ? 0.68 : 0.8;
    picked.forEach((leaf, i) => {
      const page = this.startTurn(leaf, forward ? 0 : Math.PI, 'auto');
      page.clock = -i * 0.085;
      page.length = page.rigid ? 0.95 : duration;
    });
    this.turned = to;
  }

  jump(turned: number) {
    this.turningPages = [];
    this.turned = Math.max(0, Math.min(this.leaves.length, turned));
  }

  /*
   * Quick swipes can start another page while the previous one is falling.
   * After the last leaf comes the page glued to the back cover: it lifts a
   * little and never turns.
   */
  private catchPage(direction: -1 | 1, next: boolean) {
    const leaf = direction < 0 ? this.turned : this.turned - 1;
    const moving = this.turningPages.findLast((page) => page.mode !== 'peek');
    const onEdge = this.turningPages.find((page) => page.leaf === leaf);
    const target = direction < 0 ? Math.PI : 0;
    if (moving) {
      if (!next || moving.mode === 'held' || moving.target !== target || onEdge)
        return moving;
    } else if (onEdge) return onEdge;
    if (leaf < 0) return null;
    if (!moving) for (const page of this.turningPages) this.drop(page);
    return this.startTurn(leaf, direction < 0 ? 0 : Math.PI, 'held');
  }

  hold(
    x: number,
    grip: number,
    direction: -1 | 1,
    next = false,
  ): TurningPage | null {
    const page = this.catchPage(direction, next);
    if (!page) return null;
    page.mode = 'held';
    page.grip = grip;
    page.finger = x;
    page.gap = edgePosition(this, page.angle, page.lead, page.rigid) - x;
    page.moved = 0;
    const lying = page.angle < 0.02 || page.angle > Math.PI - 0.02;
    const initialAngle = page.angle > 1.5 ? Math.PI : 0;
    page.start = lying ? { x, angle: initialAngle } : null;
    return page;
  }

  drag(page: TurningPage, x: number) {
    const step = x - page.finger;
    page.finger = x;
    page.moved += Math.abs(step);
    // Pulled back mid-turn, the edge leads the other way.
    const pull = 1 - Math.exp(-Math.abs(step) / (this.width * 0.16));
    page.lead += (Math.sign(-step) - page.lead) * pull;
    // The edge catches up with the finger over the first bit of the pull.
    page.gap *= Math.exp(-Math.abs(step) / (this.width * 0.3));
  }

  private fallsLeft(page: TurningPage, speed: number, thrown: boolean) {
    if (thrown) return speed < 0;
    const angle = Math.max(
      0,
      Math.min(Math.PI, page.angle + page.speed * 0.12),
    );
    return (
      edgePosition(this, angle, page.lead, page.rigid) <
      this.tipping * this.width
    );
  }

  release(page: TurningPage, speed: number) {
    const thrown = Math.abs(speed) > 340;
    const glued = page.leaf === this.leaves.length;
    const left = !glued && this.fallsLeft(page, speed, thrown);
    page.mode = 'fall';
    page.target = left ? Math.PI : 0;
    if (thrown && !glued)
      page.speed = Math.max(
        -11,
        Math.min(11, (-speed / this.width) * 1.5 + page.speed * 0.3),
      );
    this.turned = left ? page.leaf + 1 : page.leaf;
    // Sheets still turning the other way can't pass the one just thrown.
    for (const sheet of this.turningPages) {
      const target = sheet.leaf < this.turned ? Math.PI : 0;
      if (sheet === page || sheet.mode === 'held' || sheet.target === target)
        continue;
      sheet.mode = 'fall';
      sheet.target = target;
    }
  }

  private drop(page: TurningPage) {
    if (page.mode !== 'peek') return;
    page.target = page.angle > Math.PI / 2 ? Math.PI : 0;
    page.mode = 'fall';
  }

  peek(side: -1 | 1 | 0, grip = 0.8) {
    const preview = this.turningPages[0];
    if (this.turningPages.length && preview?.mode !== 'peek') return;
    const leaf = side > 0 ? this.turned : this.turned - 1;
    if (preview && (!side || preview.leaf !== leaf)) {
      this.drop(preview);
      return;
    }
    if (!side || leaf < 0 || leaf >= this.leaves.length) return;
    const page =
      preview ?? this.startTurn(leaf, side > 0 ? 0 : Math.PI, 'peek');
    page.grip += (grip - page.grip) * 0.4;
    const lift = page.rigid ? 0.1 : 0.19;
    page.target = side > 0 ? lift : Math.PI - lift;
  }

  private followFinger(page: TurningPage, dt: number) {
    let goal = angleAt(this, page.finger + page.gap, page.lead, page.rigid);
    // Comes up with the first bit of the pull, not all at once.
    if (page.start) {
      const pulled = Math.abs(page.finger - page.start.x) / (this.width * 0.16);
      goal =
        page.start.angle + (goal - page.start.angle) * (1 - Math.exp(-pulled));
    }
    // Gives less and less the further it is pulled.
    if (page.leaf === this.leaves.length)
      goal = GLUED * (1 - Math.exp(-goal / GLUED));
    const before = page.angle;
    page.angle += (goal - page.angle) * (1 - Math.exp(-dt / 0.026));
    page.speed += ((page.angle - before) / dt - page.speed) * 0.4;
  }
  private turnAutomatically(page: TurningPage, dt: number) {
    page.clock += dt;
    const t = Math.max(0, Math.min(1, page.clock / page.length));
    const back = page.target === 0;
    const before = page.angle;
    page.angle = Math.PI * (back ? 1 - ease(t) : ease(t));
    page.speed = (page.angle - before) / dt;
    // Pulled up by the edge, then falling with the edge behind.
    page.lead = (back ? -1 : 1) * (1.02 - 1.5 * t);
    if (t === 1) page.angle = page.target;
  }
  private settlePage(page: TurningPage, dt: number) {
    const stiff = page.mode === 'peek' ? 13 : 9.6;
    const pull = stiff * stiff * (page.target - page.angle);
    // Two small steps keep the spring steady when frames are late.
    for (let i = 0; i < 2; i++) {
      page.speed += ((pull - 2 * stiff * page.speed) * dt) / 2;
      page.angle += (page.speed * dt) / 2;
    }
    page.angle = Math.max(0, Math.min(Math.PI, page.angle));
    const side = page.target > 1.5 ? 1 : -1;
    const lead = page.mode === 'peek' ? -side : side * -0.35;
    page.lead += (lead - page.lead) * (1 - Math.exp(-dt * 6.5));
  }
  step(seconds: number) {
    const dt = Math.min(seconds, 1 / 24);
    for (const page of this.turningPages) {
      if (page.mode === 'held') this.followFinger(page, dt);
      else if (page.mode === 'auto') this.turnAutomatically(page, dt);
      else this.settlePage(page, dt);
    }
    // Sheets can't pass through each other.
    for (let i = this.turningPages.length - 2; i >= 0; i--) {
      const sheet = this.turningPages[i]!;
      const next = this.turningPages[i + 1]!;
      if (sheet.mode === 'held')
        next.angle = Math.max(0, Math.min(next.angle, sheet.angle - 0.02));
      else
        sheet.angle = Math.min(
          Math.PI,
          Math.max(sheet.angle, next.angle + 0.02),
        );
    }
    this.turningPages = this.turningPages.filter(
      (sheet) =>
        sheet.mode === 'held' ||
        sheet.mode === 'peek' ||
        (sheet.mode === 'auto' && sheet.clock < sheet.length) ||
        (sheet.mode === 'fall' &&
          (Math.abs(sheet.angle - sheet.target) > 0.0015 ||
            Math.abs(sheet.speed) > 0.05)),
    );
    return this.turningPages.length > 0;
  }
}
