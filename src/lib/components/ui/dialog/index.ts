import Content from './dialog-content.svelte';
import Overlay from './dialog-overlay.svelte';

import { Dialog as DialogPrimitive } from '#lib/primitives/index.ts';

const Root = DialogPrimitive.Root;
const Portal = DialogPrimitive.Portal;

export {
  Root,
  Portal,
  Overlay,
  Content,
  //
  Root as Dialog,
  Portal as DialogPortal,
  Overlay as DialogOverlay,
  Content as DialogContent,
};
