import { isFieldSet } from '@bufbuild/protobuf';
import { hmac } from '@noble/hashes/hmac.js';
import { scryptAsync } from '@noble/hashes/scrypt.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { Response_PasswordSaltSchema, type Response_PasswordSalt } from '../generated';
import { hashPassword } from './passwordHasher';

const DEFAULT_COST = { n: 32768, r: 8, p: 1 };
// The desktop per-field limits alone permit a 4 GiB allocation. Allow twice
// the default workspace and four times the default work in a browser tab.
const MAX_MEMORY = 64 * 1024 * 1024 + 128 * 1024;
const MAX_WORK = 4 * DEFAULT_COST.n * DEFAULT_COST.r * DEFAULT_COST.p;
const encode = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes));
const decode = (value: string): Uint8Array => Uint8Array.from(atob(value), (c) => c.charCodeAt(0));

export class PasswordRequiredError extends Error {}
export class AuthenticationDowngradeError extends Error {}

export function costParamsAreSane(n: number, r: number, p: number): boolean {
  return Number.isInteger(n) && n >= 1024 && n <= 2 ** 20 && (n & (n - 1)) === 0
    && Number.isInteger(r) && r >= 1 && r <= 32 && Number.isInteger(p) && p >= 1 && p <= 16
    && 128 * r * (n + p + 1) <= MAX_MEMORY && n * r * p <= MAX_WORK;
}

export async function deriveScryptKey(
  password: string, salt: Uint8Array, n: number, r: number, p: number, signal?: AbortSignal,
): Promise<Uint8Array> {
  if (!costParamsAreSane(n, r, p)) {
    throw new Error('Login failed: the server requested unsafe password parameters');
  }
  signal?.throwIfAborted();
  return scryptAsync(new TextEncoder().encode(password), salt, {
    N: n, r, p, dkLen: 64, maxmem: MAX_MEMORY,
    onProgress: signal && (() => signal.throwIfAborted()),
  });
}

const formatVerifier = (salt: string, key: Uint8Array, n: number, r: number, p: number): string =>
  `$scrypt$${n}$${r}$${p}$${salt}$${encode(key)}`;

export async function generatePasswordVerifier(password: string, signal?: AbortSignal): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const { n, r, p } = DEFAULT_COST;
  return formatVerifier(encode(salt), await deriveScryptKey(password, salt, n, r, p, signal), n, r, p);
}

function decodeSalt(value: string): Uint8Array {
  if (!value || value.length > 88) {
    throw new Error('Invalid password salt');
  }
  const bytes = decode(value);
  if (!bytes.length || bytes.length > 64 || encode(bytes) !== value) {
    throw new Error('Invalid password salt');
  }
  return bytes;
}

export function checkLegacyCredential(stored: string | undefined, salt: string): void {
  if (stored?.startsWith('$scrypt$')) {
    throw new AuthenticationDowngradeError();
  }
  if (stored && (!stored.startsWith(salt) || !/^[A-Za-z0-9+/]{86}==$/.test(stored.slice(salt.length)))) {
    throw new PasswordRequiredError();
  }
}

export function challengeResponse(key: Uint8Array, nonce: Uint8Array): string {
  return `$challenge$${encode(nonce)}$${encode(hmac(sha256, key, nonce))}`;
}

export async function prepareChallengeLogin(
  salt: Response_PasswordSalt,
  password?: string,
  stored?: string,
  signal?: AbortSignal,
): Promise<{ hashedPassword: string; credential: string }> {
  if (salt.nonce.length !== 32) {
    throw new Error('Invalid challenge');
  }
  let key: Uint8Array;
  let credential: string;
  if (salt.needsMigration) {
    checkLegacyCredential(stored, salt.passwordSalt);
    if (!password && !stored) {
      throw new PasswordRequiredError();
    }
    credential = password ? await hashPassword(salt.passwordSalt, password) : stored!;
    key = new TextEncoder().encode(credential);
  } else {
    const n = isFieldSet(salt, Response_PasswordSaltSchema.field.n) ? salt.n : DEFAULT_COST.n;
    const r = isFieldSet(salt, Response_PasswordSaltSchema.field.r) ? salt.r : DEFAULT_COST.r;
    const p = isFieldSet(salt, Response_PasswordSaltSchema.field.p) ? salt.p : DEFAULT_COST.p;
    const scryptSalt = isFieldSet(salt, Response_PasswordSaltSchema.field.scryptSalt) ? salt.scryptSalt : salt.passwordSalt;
    const bytes = decodeSalt(scryptSalt);
    if (!costParamsAreSane(n, r, p)) {
      throw new Error('Login failed: the server requested unsafe password parameters');
    }
    if (password) {
      key = await deriveScryptKey(password, bytes, n, r, p, signal);
      credential = formatVerifier(scryptSalt, key, n, r, p);
    } else {
      // A changed salt or cost invalidates a saved verifier. Never answer
      // a different account's challenge with it.
      if (!stored || stored.length > 256 || !/^[A-Za-z0-9+/]{86}==$/.test(stored.slice(-88))) {
        throw new PasswordRequiredError();
      }
      key = decode(stored.slice(-88));
      if (formatVerifier(scryptSalt, key, n, r, p) !== stored) {
        throw new PasswordRequiredError();
      }
      credential = stored;
    }
  }
  return { hashedPassword: challengeResponse(key, salt.nonce), credential };
}
