import { describe, expect, it } from 'vitest';
import {
  hashPassword,
  MAX_PBKDF2_ITERATIONS,
  MIN_PBKDF2_ITERATIONS,
  PBKDF2_ITERATIONS,
  resolvePbkdf2Iterations,
  verifyPassword,
} from '../../web-worker/password';

describe('worker password hashing', () => {
  it('uses 100,000 PBKDF2 iterations by default and verifies valid and invalid passwords', async () => {
    expect(PBKDF2_ITERATIONS).toBe(100_000);
    const password = 'correct-horse-battery-staple';
    const hashA = await hashPassword(password);
    const hashB = await hashPassword(password);

    expect(hashA).toMatch(/^100000:[a-f0-9]{32}:[a-f0-9]{64}$/);
    expect(hashB).not.toBe(hashA);
    expect(await verifyPassword(password, hashA)).toBe(true);
    expect(await verifyPassword('wrong-password-value', hashA)).toBe(false);
  });

  it('verifies hashes across the safe iteration range without breaking existing accounts', async () => {
    const password = 'flexible-pbkdf2-password-2026';
    const hash60k = await hashPassword(password, 60_000);
    const hash100k = await hashPassword(password, 100_000);

    expect(hash60k).toMatch(/^60000:[a-f0-9]{32}:[a-f0-9]{64}$/);
    expect(await verifyPassword(password, hash60k)).toBe(true);
    expect(await verifyPassword(password, hash100k)).toBe(true);
    expect(await verifyPassword('wrong-password-value', hash60k)).toBe(false);

    expect(resolvePbkdf2Iterations(undefined)).toBe(PBKDF2_ITERATIONS);
    expect(resolvePbkdf2Iterations('')).toBe(PBKDF2_ITERATIONS);
    expect(resolvePbkdf2Iterations('invalid')).toBe(PBKDF2_ITERATIONS);
    expect(resolvePbkdf2Iterations('60000')).toBe(60_000);
    expect(resolvePbkdf2Iterations('1000')).toBe(MIN_PBKDF2_ITERATIONS);
    expect(resolvePbkdf2Iterations('600000')).toBe(MAX_PBKDF2_ITERATIONS);
  });

  it('rejects missing, empty, malformed, and out-of-range stored hashes', async () => {
    const valid = await hashPassword('correct-horse-battery-staple');
    const tooHigh = valid.replace(/^100000:/, '600000:');
    const tooLow = valid.replace(/^100000:/, '10000:');

    expect(await verifyPassword('anything', undefined)).toBe(false);
    expect(await verifyPassword('anything', '')).toBe(false);
    expect(await verifyPassword('anything', 'not-a-valid-hash')).toBe(false);
    expect(await verifyPassword('correct-horse-battery-staple', tooHigh)).toBe(false);
    expect(await verifyPassword('correct-horse-battery-staple', tooLow)).toBe(false);
  });
});
