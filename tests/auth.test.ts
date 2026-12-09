import { describe, it, expect } from 'vitest';
import { createAccessToken, verifyAccessToken, isAccessCodeValid, requireAccess } from '@/lib/auth';

describe('auth', () => {
  it('accepts exact access code and rejects wrong or missing secret', () => {
    expect(isAccessCodeValid('lop11-2026', 'lop11-2026')).toBe(true);
    expect(isAccessCodeValid('wrong', 'lop11-2026')).toBe(false);
    expect(isAccessCodeValid('', undefined)).toBe(false);
    expect(isAccessCodeValid('anything', '')).toBe(false);
  });

  it('verifies valid HMAC token and rejects tampered or missing token', () => {
    const token = createAccessToken('lop11-2026');
    expect(verifyAccessToken(token, 'lop11-2026')).toBe(true);
    expect(verifyAccessToken(token + 'x', 'lop11-2026')).toBe(false);
    expect(verifyAccessToken(token, 'other-secret')).toBe(false);
    expect(verifyAccessToken(undefined, 'lop11-2026')).toBe(false);
  });

  it('requireAccess fails closed when ACCESS_CODE is unset (Review Focus #4)', () => {
    const prev = process.env.ACCESS_CODE;
    delete process.env.ACCESS_CODE;
    const res = requireAccess(new Request('http://localhost/api/solve'));
    expect(res?.status).toBe(503);
    if (prev !== undefined) process.env.ACCESS_CODE = prev;
  });

  it('requireAccess returns 401 without valid cookie and null with valid cookie', () => {
    process.env.ACCESS_CODE = 'test-secret';
    const unauth = requireAccess(new Request('http://localhost/api/solve'));
    expect(unauth?.status).toBe(401);

    const token = createAccessToken('test-secret');
    const auth = requireAccess(
      new Request('http://localhost/api/solve', { headers: { cookie: `tg_access=${token}` } })
    );
    expect(auth).toBeNull();
  });
});
