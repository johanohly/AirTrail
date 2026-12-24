import { cubicIn, cubicOut } from 'svelte/easing';
import { prefersReducedMotion } from 'svelte/motion';

/** In over the right edge of the screen, and out the same way. */
export const fly = (
  _: Element,
  { out = false, beyond = 60 }: { out?: boolean; beyond?: number } = {},
) => {
  const duration = out ? 380 : 520;
  return {
    duration: prefersReducedMotion.current ? 0 : duration,
    easing: out ? cubicIn : cubicOut,
    css: (t: number) =>
      `transform:translateX(calc(${1 - t} * (100% + ${beyond}px))) rotate(${(1 - t) * 9}deg)`,
  };
};
