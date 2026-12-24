import type { PageTurnPhysics, TurningPage } from './page-turn-physics';

type GestureTarget = {
  stage: HTMLElement | undefined;
  single: boolean;
  canHover: boolean;
  hasRenderer: boolean;
  startAnimation: () => boolean;
  syncPages: () => void;
  requestFrame: () => void;
  turnTo: (position: number) => Promise<void>;
  setDragging: (dragging: boolean) => void;
};

export const pageTurnGestures = (
  physics: PageTurnPhysics,
  target: GestureTarget,
) => {
  let held: TurningPage | null = null;
  let press: { id: number; x: number; y: number; touch: boolean } | null = null;
  let trail: { x: number; t: number }[] = [];

  let didDrag = false;
  /** The sheet went on without the finger: it was dropped, or a jump took it. */
  const cancelDrag = () => {
    held = null;
    press = null;
    target.setDragging(false);
  };

  const pointerPosition = (event: MouseEvent) => {
    const box = target.stage!.getBoundingClientRect();
    const spine = target.single ? box.left : box.left + box.width / 2;
    return {
      x: event.clientX - spine,
      v: (event.clientY - box.top) / physics.height,
    };
  };
  const pointerDown = (event: PointerEvent) => {
    if (event.button || press) return;
    didDrag = false;
    // The screen's edges belong to the browser's own back swipe.
    if (
      event.pointerType === 'touch' &&
      (event.clientX < 20 || event.clientX > window.innerWidth - 12)
    )
      return;
    press = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      touch: event.pointerType === 'touch',
    };
    trail = [{ x: event.clientX, t: event.timeStamp }];
  };
  const startDrag = (event: PointerEvent, x: number, v: number) => {
    if (!press) return;
    const dx = event.clientX - press.x;
    const dy = event.clientY - press.y;
    if (Math.abs(dx) < 6) return;
    if (press.touch && Math.abs(dy) > Math.abs(dx)) return;
    const from = x - dx;
    const outward = !target.single && (from > 0 ? dx > 0 : dx < 0);
    if (
      (outward || (!physics.turned && dx > 0)) &&
      !physics.turningPages.length
    ) {
      press = null;
      return;
    }
    if (!target.startAnimation()) {
      didDrag = true;
      target.stage!.setPointerCapture(event.pointerId);
      return;
    }
    held = physics.hold(
      from,
      Math.max(0, Math.min(1, v)),
      dx < 0 ? -1 : 1,
      !outward,
    );
    if (!held) {
      press = null;
      return;
    }
    target.setDragging(true);
    didDrag = true;
    target.stage!.setPointerCapture(event.pointerId);
    target.syncPages();
    target.requestFrame();
  };
  const pointerMove = (event: PointerEvent) => {
    // The button came up outside the book, where nothing was heard of it.
    if (press && !held && event.pointerType === 'mouse' && !event.buttons)
      press = null;
    if (!press || event.pointerId !== press.id) {
      if (event.pointerType === 'mouse' && !event.buttons) hover(event);
      return;
    }
    const { x, v } = pointerPosition(event);
    if (!held) startDrag(event, x, v);
    if (!held) return;
    physics.drag(held, x);
    trail.push({ x: event.clientX, t: event.timeStamp });
    if (trail.length > 8) trail.shift();
  };
  const pointerUp = (event: PointerEvent) => {
    if (!press || event.pointerId !== press.id) return;
    const dx = event.clientX - press.x;
    press = null;
    if (!held) {
      if (
        didDrag &&
        event.type !== 'pointercancel' &&
        Math.abs(dx) > physics.width * 0.16
      )
        void target.turnTo(physics.turned + (dx < 0 ? 1 : -1));
      return;
    }
    const recent = trail.filter((p) => event.timeStamp - p.t < 90);
    const first = recent[0];
    const speed =
      first && event.timeStamp - first.t > 8 && event.type !== 'pointercancel'
        ? ((event.clientX - first.x) / (event.timeStamp - first.t)) * 1000
        : 0;
    physics.release(held, speed);
    cancelDrag();
    target.syncPages();
    target.requestFrame();
  };
  const click = (event: MouseEvent) => {
    // The end of a drag is not a press on what lies underneath.
    if (!didDrag || !event.detail) {
      // The button beside the book does the same for keyboards.
      const tab =
        event.target instanceof Element && event.target.closest('.tab');
      if (!physics.turned && !tab && pointerPosition(event).x > 0)
        void target.turnTo(1);
      return;
    }
    didDrag = false;
    event.preventDefault();
    event.stopPropagation();
  };

  const EDGE = 38;

  const sideAt = (x: number): -1 | 1 | 0 => {
    if (x > physics.width - EDGE && x < physics.width + 14) return 1;
    if (!target.single && x < -physics.width + EDGE && x > -physics.width - 14)
      return -1;
    return 0;
  };
  const hover = (event: PointerEvent) => {
    if (!target.canHover) return;
    const { x, v } = pointerPosition(event);
    // On its way out, or over a tab, the pointer isn't about to turn a page.
    const away =
      event.type === 'pointerleave' ||
      (event.target instanceof Element && !!event.target.closest('.tab'));
    const side = !away && v > 0 && v < 1 ? sideAt(x) : 0;
    if (
      !target.hasRenderer &&
      (!side || (!physics.turned && side < 0) || !target.startAnimation())
    )
      return;
    const before = physics.turningPages.length;
    physics.peek(side, v);
    if (physics.turningPages.length || before) {
      target.syncPages();
      target.requestFrame();
    }
  };

  return {
    pointerDown,
    pointerMove,
    pointerUp,
    click,
    leave(event: PointerEvent) {
      if (!press) hover(event);
    },
    cancelDrag,
    releaseIfTurning() {
      if (held && held.mode !== 'held') cancelDrag();
    },
  };
};
