import { tick } from 'svelte';

/**
 * Shows the rest of a list and moves focus to the first new row, which takes
 * the "Show more" button's place. If focus were on the button when it goes
 * away, the dialog would focus its first control and scroll to the top.
 */
export const revealMore = async (
  button: HTMLButtonElement,
  reveal: () => void,
) => {
  const list = button.parentElement;
  const index = [...(list?.querySelectorAll('button') ?? [])].indexOf(button);
  button
    .closest<HTMLElement>('[role="dialog"]')
    ?.focus({ preventScroll: true });

  reveal();
  await tick();
  list?.querySelectorAll('button')[index]?.focus({ preventScroll: true });
};
