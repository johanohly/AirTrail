export const toTitleCase = (str: string) => {
  return str.replace(/\w\S*/g, (txt) => {
    return txt.charAt(0).toUpperCase() + txt.substring(1).toLowerCase();
  });
};

export const snakeToTitleCase = (str: string) => {
  return toTitleCase(str.replace(/_/g, ' '));
};

export const pluralize = (count: number, singular: string, plural?: string) => {
  return count === 1 ? singular : (plural ?? `${singular}s`);
};

export const quantify = (count: number, singular: string, plural?: string) => {
  return `${count} ${pluralize(count, singular, plural)}`;
};

export const leq = (a: string, b: string) => {
  return a.toLowerCase() === b.toLowerCase();
};

const RANDOM_STRING_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789';
// Bytes at or above this would favour the first characters, so they are skipped.
const UNBIASED_BYTE_LIMIT = 256 - (256 % RANDOM_STRING_CHARS.length);

/** Share slugs are bearer secrets, so this must stay cryptographically random. */
export const generateRandomString = (length: number = 12): string => {
  const bytes = new Uint8Array(length * 2);
  let result = '';
  while (result.length < length) {
    crypto.getRandomValues(bytes);
    for (const byte of bytes) {
      if (byte >= UNBIASED_BYTE_LIMIT) continue;
      result += RANDOM_STRING_CHARS[byte % RANDOM_STRING_CHARS.length];
      if (result.length === length) break;
    }
  }
  return result;
};

export const generateUUID = (): string => {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  // Fallback for environments without crypto.randomUUID
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
};
