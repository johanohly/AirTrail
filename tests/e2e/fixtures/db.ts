import { test as base } from '@playwright/test';

import { DISMISSED_VERSION_KEY } from '#lib/utils/version-storage.ts';

export const test = base.extend<{ prepareLocalStorage: void }>({
  prepareLocalStorage: [
    async ({ page }, use) => {
      await page.addInitScript((dismissedVersionKey) => {
        globalThis.localStorage.setItem(dismissedVersionKey, 'v999.9.9');
      }, DISMISSED_VERSION_KEY);

      await use();
    },
    { auto: true },
  ],
});
