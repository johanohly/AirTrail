import { page } from '$app/state';

// Shallow navigation keeps the loaded flights available offline.
export const recapUrl = () => page.shallow?.url ?? page.url;

export const selectedYear = (fallback: number) => {
  const requested = recapUrl().searchParams.get('year');
  return requested && /^[1-9]\d{3}$/.test(requested)
    ? Number(requested)
    : fallback;
};
