const PARAM = 'flight';

export const flightLink = (id: number) => `/?${PARAM}=${id}`;

export const readFlightLink = (): number | null => {
  if (typeof window === 'undefined') return null;
  const value = new URLSearchParams(window.location.search).get(PARAM);
  if (!value || !/^\d+$/.test(value)) return null;
  return Number(value);
};

/*
 * Drops the parameter once the flight is open, so closing its details or
 * reloading doesn't bring it back. History state stays, since SvelteKit keeps
 * its own keys there.
 */
export const stripFlightLink = (): void => {
  if (typeof window === 'undefined') return;
  const params = new URLSearchParams(window.location.search);
  if (!params.has(PARAM)) return;
  params.delete(PARAM);
  const search = params.size ? `?${params}` : '';
  history.replaceState(
    history.state,
    '',
    `${window.location.pathname}${search}${window.location.hash}`,
  );
};
