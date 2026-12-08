import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createSessionToken,
  hashOtpCode,
  generateOtpCode,
  normalizeEmail,
  normalizePhone,
  verifySessionToken,
} from '../../lib/leader-tokens';

const SECRET = process.env.LEADER_SESSION_SECRET!;

afterEach(() => {
  process.env.LEADER_SESSION_SECRET = SECRET;
  vi.useRealTimers();
});

describe('leader session tokens', () => {
  it('round-trips a leader id', () => {
    const token = createSessionToken(42);
    expect(verifySessionToken(token)).toMatchObject({ leaderId: '42' });
  });

  it('carries the optional session max age', () => {
    const token = createSessionToken('7', 60_000, { sessionMaxAgeSeconds: 3600 });
    expect(verifySessionToken(token)).toMatchObject({ leaderId: '7', sessionMaxAgeSeconds: 3600 });
  });

  it('rejects a token whose leader id was swapped', () => {
    const [, expires, sig] = createSessionToken(42).split('.');
    const forgedPayload = Buffer.from('1').toString('base64url');
    expect(verifySessionToken(`${forgedPayload}.${expires}.${sig}`)).toBeNull();
  });

  it('rejects a token whose expiry was extended', () => {
    const [payload, expires, sig] = createSessionToken(42).split('.');
    expect(verifySessionToken(`${payload}.${Number(expires) + 1_000_000}.${sig}`)).toBeNull();
  });

  it('rejects an expired token', () => {
    vi.useFakeTimers();
    const token = createSessionToken(42, 1000);
    vi.advanceTimersByTime(1001);
    expect(verifySessionToken(token)).toBeNull();
  });

  it('rejects a token signed with a different secret', () => {
    const token = createSessionToken(42);
    process.env.LEADER_SESSION_SECRET = 'a-completely-different-secret-of-32-plus-chars';
    expect(verifySessionToken(token)).toBeNull();
  });

  it.each([undefined, null, '', 'garbage', 'a.b', 'a.b.c.d'])('rejects malformed token %s', (token) => {
    expect(verifySessionToken(token as string | null | undefined)).toBeNull();
  });

  it('refuses to sign with a missing or short secret', () => {
    process.env.LEADER_SESSION_SECRET = 'too-short';
    expect(() => createSessionToken(42)).toThrow(/LEADER_SESSION_SECRET/);
  });
});

describe('OTP helpers', () => {
  it('generates six digits', () => {
    for (let i = 0; i < 50; i++) expect(generateOtpCode()).toMatch(/^\d{6}$/);
  });

  it('hashes deterministically without storing the code', () => {
    expect(hashOtpCode('123456')).toBe(hashOtpCode('123456'));
    expect(hashOtpCode('123456')).not.toContain('123456');
  });
});

describe('contact normalization', () => {
  it('compares phones by their last ten digits', () => {
    expect(normalizePhone('+1 (555) 123-4567')).toBe('5551234567');
  });

  it('lowercases and trims emails', () => {
    expect(normalizeEmail('  Jane@Example.COM ')).toBe('jane@example.com');
  });
});
