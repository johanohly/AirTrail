import { db } from '@test/db';
import { generateId } from 'lucia';

import { hashArgon2 } from '#lib/server/utils/hash.ts';

export interface User {
  id: string;
  username: string;
  password: string;
  displayName: string;
}

const hashes = new Map<string, Promise<string>>();

/** Hashing is slow on purpose, and nearly every user has the same password. */
const hashOnce = (password: string) => {
  const hash = hashes.get(password) ?? hashArgon2(password);
  hashes.set(password, hash);
  return hash;
};

export const usersFactory = {
  async create(
    overrides: Partial<Omit<User, 'id'>> = {},
  ): Promise<{ user: User }> {
    const plainPassword = overrides.password || 'testPassword123';

    const user: User = {
      id: generateId(15),
      username: `user_${generateId(8)}`,
      password: plainPassword,
      displayName: overrides.displayName || 'Test User',
      ...overrides,
    };

    await db
      .insertInto('user')
      .values({
        id: user.id,
        username: user.username,
        password: await hashOnce(plainPassword),
        displayName: user.displayName,
        roleId: 'role-administrator',
        isOwner: false,
      })
      .execute();

    return { user };
  },
};
