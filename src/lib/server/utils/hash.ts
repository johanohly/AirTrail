import { createHash } from 'node:crypto';

import { hash, type Options, verify } from '@node-rs/argon2';

const hashingOptions: Options = {
  memoryCost: 19456,
  timeCost: 2,
  outputLen: 32,
  parallelism: 1,
};

/*
 * A hash of a random string, made with `hashingOptions`. Login verifies against
 * it when the username has no password to check, so an unknown username costs
 * as much time as a wrong password and response times don't reveal which
 * accounts exist. Keep its parameters in step with `hashingOptions`.
 */
export const DUMMY_ARGON2_HASH =
  '$argon2id$v=19$m=19456,t=2,p=1$waFz4XzkUtSNEBSGBRTcpA$U6uLDD4l/XMGcj9sGCtA/sHyaQ2/0IoGrQcOHcILaAY';

export const hashArgon2 = async (string: string): Promise<string> => {
  return hash(normalize(string), hashingOptions);
};

export const verifyArgon2 = async (
  hashedString: string,
  string: string,
): Promise<boolean> => {
  return await verify(hashedString, normalize(string), hashingOptions);
};

export const hashSha256 = (string: string): string => {
  return createHash('sha256').update(normalize(string)).digest('base64');
};

const normalize = (string: string): string => {
  return string.normalize('NFKC');
};
