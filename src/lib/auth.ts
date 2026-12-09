import { createHmac, timingSafeEqual } from 'node:crypto';

export const ACCESS_COOKIE_NAME = 'tg_access';

const TOKEN_PAYLOAD = 'trogiang-access-v1';

function safeEqualUtf8(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

function extractCookie(cookieHeader: string | null, name: string): string | undefined {
  if (!cookieHeader) return undefined;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === name) {
      return part.slice(idx + 1).trim();
    }
  }
  return undefined;
}

/** Creates a deterministic HMAC-SHA256 access token bound to the server secret. */
export function createAccessToken(secret: string): string {
  return createHmac('sha256', secret).update(TOKEN_PAYLOAD).digest('hex');
}

/** Verifies an access cookie token against the server secret in constant time. */
export function verifyAccessToken(
  token: string | undefined,
  secret: string | undefined,
): boolean {
  if (!token || !secret) return false;
  return safeEqualUtf8(token, createAccessToken(secret));
}

/** Compares a submitted access code against the configured secret in constant time. */
export function isAccessCodeValid(
  input: string,
  expected: string | undefined,
): boolean {
  if (!input || !expected) return false;
  return safeEqualUtf8(input, expected);
}

/** Enforces access control on API routes, failing closed with 503 if unconfigured. */
export function requireAccess(req: Request): Response | null {
  const secret = process.env.ACCESS_CODE;
  if (!secret) {
    return Response.json(
      { error: 'Chưa cấu hình mã truy cập trên máy chủ.' },
      { status: 503 },
    );
  }
  const token = extractCookie(req.headers.get('cookie'), ACCESS_COOKIE_NAME);
  if (!verifyAccessToken(token, secret)) {
    return Response.json(
      { error: 'Vui lòng nhập mã truy cập.' },
      { status: 401 },
    );
  }
  return null;
}
