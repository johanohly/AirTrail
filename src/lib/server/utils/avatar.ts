import { createHash } from 'node:crypto';

import sharp, { type Metadata } from 'sharp';
import type { Transaction } from 'kysely';

import { OAUTH_ALLOW_INSECURE_HTTP } from '$app/env/private';
import { db } from '#lib/db/index.ts';
import type { DB } from '#lib/db/schema.d.ts';
import type { User } from '#lib/db/types.ts';
import { MAX_FILE_SIZE } from '#lib/server/utils/uploads.ts';

export const AVATAR_SIZE = 256;

const OAUTH_PICTURE_TIMEOUT_MS = 5_000;
const MAX_PICTURE_REDIRECTS = 3;
// Decoding stops past this many pixels, so a small file cannot expand into a
// huge bitmap.
const MAX_INPUT_PIXELS = 40_000_000;
// What sharp's `metadata().format` reports; AVIF is `heif`.
const ACCEPTED_FORMATS = ['png', 'jpeg', 'webp', 'gif', 'heif'];

export type AvatarSource = NonNullable<User['avatarSource']>;

export class AvatarError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AvatarError';
  }
}

/**
 * Re-encodes an image as a square WebP. Re-encoding drops EXIF and other
 * metadata (such as GPS position) and keeps only the first animation frame.
 * Vector formats are rejected because SVG can carry scripts.
 */
export const processAvatar = async (input: Uint8Array): Promise<Buffer> => {
  if (input.byteLength > MAX_FILE_SIZE) {
    throw new AvatarError('Image is too large (max 5 MB)');
  }

  // Reading the metadata only parses the header, so it is safe before the
  // pixel check.
  let metadata: Metadata;
  try {
    metadata = await sharp(input, { limitInputPixels: false }).metadata();
  } catch {
    throw new AvatarError('File is not a supported image');
  }
  if (!metadata.format || !ACCEPTED_FORMATS.includes(metadata.format)) {
    throw new AvatarError('Use a PNG, JPEG, WebP, GIF or AVIF image');
  }
  if ((metadata.width ?? 0) * (metadata.height ?? 0) > MAX_INPUT_PIXELS) {
    throw new AvatarError('Image is too large (max 40 megapixels)');
  }

  try {
    return await sharp(input, {
      limitInputPixels: MAX_INPUT_PIXELS,
      failOn: 'error',
    })
      .rotate()
      .resize(AVATAR_SIZE, AVATAR_SIZE, { fit: 'cover' })
      .webp({ quality: 82 })
      .toBuffer();
  } catch {
    throw new AvatarError('Could not read this image');
  }
};

export const avatarHash = (data: Uint8Array) =>
  createHash('sha256').update(data).digest('base64url').slice(0, 16);

/** Stores a processed avatar, or removes it with `null`. */
export const writeAvatar = async (
  trx: Transaction<DB>,
  userId: string,
  avatar: { data: Buffer; hash: string; source: AvatarSource } | null,
) => {
  if (!avatar) {
    await trx.deleteFrom('userAvatar').where('userId', '=', userId).execute();
  } else {
    const updatedAt = new Date();
    await trx
      .insertInto('userAvatar')
      .values({ userId, data: avatar.data, updatedAt })
      .onConflict((oc) =>
        oc.column('userId').doUpdateSet({ data: avatar.data, updatedAt }),
      )
      .execute();
  }
  await trx
    .updateTable('user')
    .set({
      avatarHash: avatar?.hash ?? null,
      avatarSource: avatar?.source ?? null,
    })
    .where('id', '=', userId)
    .execute();
};

export const getAvatar = async (userId: string, hash: string) => {
  const row = await db
    .selectFrom('userAvatar')
    .innerJoin('user', 'user.id', 'userAvatar.userId')
    .select('userAvatar.data')
    .where('userAvatar.userId', '=', userId)
    .where('user.avatarHash', '=', hash)
    .executeTakeFirst();
  return row?.data ?? null;
};

const readLimited = async (response: Response, limit: number) => {
  const declared = Number(response.headers.get('content-length'));
  if (declared > limit) throw new AvatarError('Picture is too large');
  if (!response.body) throw new AvatarError('Picture response is empty');

  const chunks: Uint8Array[] = [];
  let total = 0;
  // Throwing out of the loop cancels the stream, so the rest isn't read.
  for await (const chunk of response.body) {
    total += chunk.byteLength;
    if (total > limit) throw new AvatarError('Picture is too large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
};

const checkPictureUrl = (url: URL) => {
  const allowHttp = OAUTH_ALLOW_INSECURE_HTTP === 'true';
  if (url.protocol !== 'https:' && !(allowHttp && url.protocol === 'http:')) {
    throw new AvatarError(`Picture URL scheme ${url.protocol} is not allowed`);
  }
};

/**
 * Downloads the picture an identity provider points to. The URL comes from
 * the provider the admin configured, so hosts on the local network are
 * allowed; self-hosted providers often serve pictures from one. Redirects
 * are followed by hand so each hop passes the same scheme check.
 */
export const fetchOAuthPicture = async (
  rawUrl: string,
  fetchImpl: typeof fetch = fetch,
): Promise<Buffer> => {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new AvatarError('Picture URL is invalid');
  }

  const signal = AbortSignal.timeout(OAUTH_PICTURE_TIMEOUT_MS);
  for (let redirects = 0; ; redirects++) {
    checkPictureUrl(url);
    const response = await fetchImpl(url, {
      redirect: 'manual',
      signal,
      headers: { Accept: 'image/*' },
    });

    const location = response.headers.get('location');
    if (response.status >= 300 && response.status < 400 && location) {
      await response.body?.cancel();
      if (redirects >= MAX_PICTURE_REDIRECTS) {
        throw new AvatarError('Picture redirects too many times');
      }
      url = new URL(location, url);
      continue;
    }

    if (!response.ok) {
      throw new AvatarError(`Picture request failed (${response.status})`);
    }
    // Object storage often serves images as `application/octet-stream`;
    // `processAvatar` checks the real format either way.
    const type = (response.headers.get('content-type') ?? '').toLowerCase();
    if (
      !type.startsWith('image/') &&
      !type.startsWith('application/octet-stream')
    ) {
      throw new AvatarError(`Picture has content type "${type}"`);
    }
    return readLimited(response, MAX_FILE_SIZE);
  }
};

const pictureClaim = (...sources: Record<string, unknown>[]) => {
  for (const source of sources) {
    const value = source.picture;
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return null;
};

export type OAuthPictureAction =
  { kind: 'none' } | { kind: 'fetch'; url: string } | { kind: 'clear' };

/** Decides what a login does to the stored picture. */
export const planOAuthPictureSync = (
  user: Pick<User, 'avatarSource'>,
  syncPicture: boolean,
  profile: Record<string, unknown>,
  idTokenClaims: Record<string, unknown>,
): OAuthPictureAction => {
  if (!syncPicture) return { kind: 'none' };
  const url = pictureClaim(profile, idTokenClaims);
  if (url) return { kind: 'fetch', url };
  // The provider dropped the picture. An upload from before sync was turned
  // on stays until the provider supplies one.
  return user.avatarSource === 'oauth' ? { kind: 'clear' } : { kind: 'none' };
};

/**
 * Updates the user's picture from the identity provider. Failures are
 * logged and never block the login.
 */
export const syncOAuthPicture = async (
  user: Pick<User, 'id' | 'avatarHash' | 'avatarSource'>,
  syncPicture: boolean,
  profile: Record<string, unknown>,
  idTokenClaims: Record<string, unknown>,
) => {
  const action = planOAuthPictureSync(
    user,
    syncPicture,
    profile,
    idTokenClaims,
  );
  try {
    if (action.kind === 'clear') {
      await db.transaction().execute((trx) => writeAvatar(trx, user.id, null));
    } else if (action.kind === 'fetch') {
      const data = await processAvatar(await fetchOAuthPicture(action.url));
      const hash = avatarHash(data);
      if (hash !== user.avatarHash || user.avatarSource !== 'oauth') {
        await db
          .transaction()
          .execute((trx) =>
            writeAvatar(trx, user.id, { data, hash, source: 'oauth' }),
          );
      }
    }
  } catch (err) {
    console.warn(
      `Could not sync the identity provider picture for user ${user.id}:`,
      err instanceof Error ? err.message : err,
    );
  }
};
