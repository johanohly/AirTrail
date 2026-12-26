import Content from './popover-content.svelte';

import { Popover as PopoverPrimitive } from '#lib/primitives/index.ts';

const Root = PopoverPrimitive.Root;
const Trigger = PopoverPrimitive.Trigger;
const Portal = PopoverPrimitive.Portal;

export {
  Root,
  Content,
  Trigger,
  Portal,
  //
  Root as Popover,
  Content as PopoverContent,
  Trigger as PopoverTrigger,
};
