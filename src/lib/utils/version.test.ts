import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { versionState } from '$lib/state.svelte';
import { checkForNewVersions } from '$lib/utils/version';

vi.mock('$app/environment', () => ({ version: '3.14.0' }));

describe('checkForNewVersions', () => {
  beforeEach(() => {
    const stored = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value),
    });
    versionState.alreadyChecked = false;
    versionState.isChecking = false;
    versionState.latestVersion = null;
    versionState.newReleases = [];
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  // Settings re-runs the check whenever it isn't checked and not checking,
  // so a failed check that stays unchecked loops.
  it.each([
    [
      'GitHub refuses',
      () => Promise.resolve(new Response('', { status: 403 })),
    ],
    ['the network fails', () => Promise.reject(new TypeError('offline'))],
    [
      'a release tag is not semver',
      () =>
        Promise.resolve(
          Response.json([
            { tag_name: 'nightly', body: '', draft: false, prerelease: false },
          ]),
        ),
    ],
  ])('settles as checked when %s', async (_, respond) => {
    vi.stubGlobal('fetch', vi.fn(respond));
    vi.spyOn(console, 'error').mockImplementation(() => {});

    await checkForNewVersions();

    expect(versionState.alreadyChecked).toBe(true);
    expect(versionState.isChecking).toBe(false);
    expect(versionState.latestVersion).toBeNull();
  });

  it('records the latest stable release', async () => {
    const releases = [
      { tag_name: 'v3.15.0', body: '', draft: false, prerelease: false },
      { tag_name: 'v3.16.0', body: '', draft: false, prerelease: true },
    ];
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(Response.json(releases))),
    );

    await checkForNewVersions();

    expect(versionState.latestVersion).toBe('3.15.0');
    expect(versionState.alreadyChecked).toBe(true);
  });
});
