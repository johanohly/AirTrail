import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';

import { hash, type Options, verify } from '@node-rs/argon2';
import { argon2id, argon2Verify } from 'hash-wasm';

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

type Argon2 = {
  hash: (string: string) => Promise<string>;
  verify: (hashedString: string, string: string) => Promise<boolean>;
};

const nativeArgon2: Argon2 = {
  hash: (string) => hash(string, hashingOptions),
  verify: (hashedString, string) =>
    verify(hashedString, string, hashingOptions),
};

// The same algorithm and parameters in WebAssembly. Its hashes and the native
// ones verify each other, but it's slower and blocks the event loop.
const wasmArgon2: Argon2 = {
  hash: (string) =>
    argon2id({
      password: string,
      salt: randomBytes(16),
      memorySize: hashingOptions.memoryCost!,
      iterations: hashingOptions.timeCost!,
      hashLength: hashingOptions.outputLen!,
      parallelism: hashingOptions.parallelism!,
      outputType: 'encoded',
    }),
  verify: (hashedString, string) =>
    argon2Verify({ password: string, hash: hashedString }),
};

/*
 * The x64 build of @node-rs/argon2 uses SSSE3 and SSE4.1 without checking for
 * them, so on an older CPU the first hash kills the process. Such CPUs hash
 * with WebAssembly instead. When the flags can't be read, assume a CPU that
 * has them.
 */
export const supportsNativeArgon2 = (
  arch: string = process.arch,
  readCpuInfo: () => string = () => readFileSync('/proc/cpuinfo', 'utf8'),
): boolean => {
  if (arch !== 'x64') return true;

  let cpuInfo: string;
  try {
    cpuInfo = readCpuInfo();
  } catch {
    return true;
  }

  const flags = cpuInfo
    .match(/^flags\s*:(.*)$/m)?.[1]
    ?.trim()
    .split(/\s+/);
  if (!flags) return true;
  return flags.includes('ssse3') && flags.includes('sse4_1');
};

let argon2: Argon2 | undefined;
const getArgon2 = (): Argon2 => {
  if (!argon2) {
    argon2 = supportsNativeArgon2() ? nativeArgon2 : wasmArgon2;
    if (argon2 === wasmArgon2) {
      console.warn(
        'This CPU lacks SSE4.1, so passwords are hashed with a slower WebAssembly version of argon2.',
      );
    }
  }
  return argon2;
};

export const argon2Implementations = { native: nativeArgon2, wasm: wasmArgon2 };

export const hashArgon2 = async (string: string): Promise<string> => {
  return getArgon2().hash(normalize(string));
};

export const verifyArgon2 = async (
  hashedString: string,
  string: string,
): Promise<boolean> => {
  return getArgon2().verify(hashedString, normalize(string));
};

export const hashSha256 = (string: string): string => {
  return createHash('sha256').update(normalize(string)).digest('base64');
};

const normalize = (string: string): string => {
  return string.normalize('NFKC');
};
