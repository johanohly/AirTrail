/*
 * The surface of the hover boxes for times and aircraft photos. They portal
 * to the body, so without a z-index of their own they'd sit under the map's
 * floating panes. Inside a modal, an inline z-index lifts them above it.
 */
export const popoverTooltipClass =
  'bg-popover text-popover-foreground z-50 rounded-md border shadow-md data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95';
