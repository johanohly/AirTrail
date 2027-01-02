import { hasClientPermission } from '#lib/authorization/permissions.ts';
import { type FlightScope } from '#lib/flight/scope.ts';
import { page } from '$app/state';

type RecapPerson = { id: string; displayName: string };

// Shallow navigation keeps the loaded flights available offline.
export const recapUrl = () => page.shallow?.url ?? page.url;

export const selectedYear = (fallback: number) => {
  const requested = recapUrl().searchParams.get('year');
  return requested && /^[1-9]\d{3}$/.test(requested)
    ? Number(requested)
    : fallback;
};

/** Everyone whose year the signed-in user may open. */
export const recapPeople = (): RecapPerson[] =>
  hasClientPermission(page.data.authorization, 'flight.read.any')
    ? page.data.users
    : [];

/** The person in the address, or the signed-in user. */
export const recapPerson = (): RecapPerson | null => {
  const id = recapUrl().searchParams.get('user');
  return recapPeople().find((user) => user.id === id) ?? page.data.user;
};

const isSelf = (person: RecapPerson | null) =>
  !person || person.id === page.data.user?.id;

/** Someone else's name, or undefined for the signed-in user. */
export const recapName = (person = recapPerson()) =>
  isSelf(person) ? undefined : person!.displayName;

export const whose = (your = 'Your', person = recapPerson()) => {
  const name = recapName(person);
  return name === undefined ? your : `${name}'s`;
};

export const recapScope = (person = recapPerson()): FlightScope =>
  isSelf(person) ? { scope: 'mine' } : { scope: 'user', userId: person!.id };

/**
 * The query string for a year, or the latest one if left out, of the same
 * person unless another is given.
 */
export const recapQuery = (
  year?: number,
  params: Record<string, string> = {},
  person = recapPerson(),
) => {
  const query = new URLSearchParams(year ? { year: String(year) } : {});
  if (!isSelf(person)) query.set('user', person!.id);
  for (const [name, value] of Object.entries(params)) query.set(name, value);
  return `?${query}`;
};
