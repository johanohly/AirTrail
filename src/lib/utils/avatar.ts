/** Where a stored profile picture is served. The hash busts caches. */
export const avatarUrl = (userId: string, hash: string) =>
  `/api/users/${encodeURIComponent(userId)}/avatar/${encodeURIComponent(hash)}`;

/**
 * Whether the user's picture comes from the identity provider and so cannot
 * be uploaded. Local accounts with no OAuth link can always upload.
 */
export const isAvatarManagedByOAuth = (
  user: { oauthId: string | null },
  syncPicture: boolean,
) => syncPicture && !!user.oauthId;
