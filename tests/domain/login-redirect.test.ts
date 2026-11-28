import { describe, expect, it } from 'vitest';
import { buildLoginUrl, sanitizeNextPath } from '@/domain/login-redirect';

describe('login redirect sanitization', () => {
  it('preserves valid same-origin paths, query strings, and hashes', () => {
    expect(sanitizeNextPath('/')).toBe('/');
    expect(sanitizeNextPath('/exams/sub-1/exam-2')).toBe('/exams/sub-1/exam-2');
    expect(sanitizeNextPath('/admin?module=sessions')).toBe('/admin?module=sessions');
    expect(sanitizeNextPath('/history?subjectId=abc#top')).toBe('/history?subjectId=abc#top');
  });

  it('rejects open redirects, login loops, protocol schemes, and control characters', () => {
    expect(sanitizeNextPath(null)).toBe('/');
    expect(sanitizeNextPath(undefined)).toBe('/');
    expect(sanitizeNextPath('')).toBe('/');
    expect(sanitizeNextPath('https://evil.example/phish')).toBe('/');
    expect(sanitizeNextPath('//evil.example/phish')).toBe('/');
    expect(sanitizeNextPath('/\\evil.example/phish')).toBe('/');
    expect(sanitizeNextPath('javascript:alert(1)')).toBe('/');
    expect(sanitizeNextPath('/login')).toBe('/');
    expect(sanitizeNextPath('/login?next=/exams')).toBe('/');
    expect(sanitizeNextPath('/login/callback')).toBe('/');
    expect(sanitizeNextPath('/exams\r\nSet-Cookie: x=1')).toBe('/');
  });

  it('builds /login without next for root or invalid targets, and encodes valid deep-links', () => {
    expect(buildLoginUrl('/')).toBe('/login');
    expect(buildLoginUrl('/login')).toBe('/login');
    expect(buildLoginUrl('//evil.example')).toBe('/login');
    expect(buildLoginUrl('/exams/sub-1?q=toan')).toBe('/login?next=%2Fexams%2Fsub-1%3Fq%3Dtoan');
  });
});
