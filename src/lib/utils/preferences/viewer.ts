import { page } from '$app/state';

import { getPreferences } from './defaults';

/*
 * The preferences to render with. A signed-out visitor of a public share has
 * none, so the share page passes along the owner's distance unit instead.
 */
export const getViewerPreferences = () =>
  getPreferences(page.data.user ?? page.data.shareOwnerPreferences);
