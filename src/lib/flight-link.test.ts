import { afterEach, describe, expect, it, vi } from 'vitest';

import { flightLink, readFlightLink, stripFlightLink } from './flight-link';

const stubLocation = (search: string, hash = '') => {
  vi.stubGlobal('window', { location: { pathname: '/', search, hash } });
  const replaceState = vi.fn();
  vi.stubGlobal('history', { state: { kept: true }, replaceState });
  return replaceState;
};

describe('flight links', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('builds a link to one flight', () => {
    expect(flightLink(42)).toBe('/?flight=42');
  });

  it('reads the flight id from the link', () => {
    stubLocation('?flight=42');
    expect(readFlightLink()).toBe(42);
  });

  it('ignores a missing or malformed id', () => {
    stubLocation('');
    expect(readFlightLink()).toBeNull();

    stubLocation('?flight=abc');
    expect(readFlightLink()).toBeNull();

    stubLocation('?flight=4.2');
    expect(readFlightLink()).toBeNull();
  });

  it('strips the id while keeping other params, hash and history state', () => {
    const replaceState = stubLocation('?flight=42&onboarding=1', '#team');
    stripFlightLink();
    expect(replaceState).toHaveBeenCalledWith(
      { kept: true },
      '',
      '/?onboarding=1#team',
    );
  });

  it('leaves the URL alone without an id', () => {
    const replaceState = stubLocation('?onboarding=1');
    stripFlightLink();
    expect(replaceState).not.toHaveBeenCalled();
  });
});
