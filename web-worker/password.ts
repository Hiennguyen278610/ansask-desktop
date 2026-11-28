export const MIN_PBKDF2_ITERATIONS = 50_000;
export const MAX_PBKDF2_ITERATIONS = 100_000;
export const PBKDF2_ITERATIONS = 100_000;
const encoder = new TextEncoder();

export function resolvePbkdf2Iterations(value?: string | number | null): number {
  if (value === undefined || value === null || value === '') return PBKDF2_ITERATIONS;
  const parsed = typeof value === 'number' ? value : Number.parseInt(String(value).trim(), 10);
  if (!Number.isFinite(parsed) || !Number.isInteger(parsed)) return PBKDF2_ITERATIONS;
  return Math.min(MAX_PBKDF2_ITERATIONS, Math.max(MIN_PBKDF2_ITERATIONS, parsed));
}

export function toHex(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function fromHex(hex: string) {
  return Uint8Array.from(hex.match(/../g) ?? [], (byte) => Number.parseInt(byte, 16));
}

function constantTimeEqual(actual: Uint8Array, expected: Uint8Array) {
  if (actual.byteLength !== expected.byteLength) return false;
  if (typeof crypto.subtle.timingSafeEqual === 'function') {
    return crypto.subtle.timingSafeEqual(actual, expected);
  }
  let diff = 0;
  for (let i = 0; i < actual.byteLength; i++) diff |= actual[i] ^ expected[i];
  return diff === 0;
}

async function derive(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256),
  );
}

export async function hashPassword(password: string, iterations = PBKDF2_ITERATIONS) {
  const effectiveIterations = resolvePbkdf2Iterations(iterations);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derive(password, salt, effectiveIterations);
  return [effectiveIterations, toHex(salt), toHex(hash)].join(':');
}

export async function verifyPassword(password: string, stored?: string) {
  const record = /^(\d+):([a-f0-9]{32}):([a-f0-9]{64})$/.exec(stored ?? '');
  const storedIterations = Number(record?.[1]);
  const valid =
    Boolean(record) &&
    Number.isInteger(storedIterations) &&
    storedIterations >= MIN_PBKDF2_ITERATIONS &&
    storedIterations <= MAX_PBKDF2_ITERATIONS;
  const salt = record && valid ? fromHex(record[2]) : new Uint8Array(16);
  const expected = record && valid ? fromHex(record[3]) : new Uint8Array(32);
  const actual = await derive(password, salt, valid ? storedIterations : PBKDF2_ITERATIONS);
  return constantTimeEqual(actual, expected) && valid;
}
