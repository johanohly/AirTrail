import { cubicOut } from 'svelte/easing';
import { prefersReducedMotion } from 'svelte/motion';

/** For parts that open below what was clicked, or fold away again. */
export const unfold = () => ({
  duration: prefersReducedMotion.current ? 0 : 200,
  easing: cubicOut,
});
