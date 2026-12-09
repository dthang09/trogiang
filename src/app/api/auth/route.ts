import { NextResponse } from 'next/server';
import {
  ACCESS_COOKIE_NAME,
  createAccessToken,
  isAccessCodeValid,
  requireAccess,
} from '@/lib/auth';

export const dynamic = 'force-dynamic';

const COOKIE_BASE_OPTIONS = {
  httpOnly: true,
  sameSite: 'lax' as const,
  path: '/',
  secure: process.env.NODE_ENV === 'production',
};

export async function GET(req: Request) {
  const configured = Boolean(process.env.ACCESS_CODE);
  const unlocked = configured && requireAccess(req) === null;
  return NextResponse.json({ unlocked, configured });
}

export async function POST(req: Request) {
  const secret = process.env.ACCESS_CODE;
  if (!secret) {
    return NextResponse.json(
      { error: 'Chưa cấu hình mã truy cập trên máy chủ.' },
      { status: 503 },
    );
  }

  let code = '';
  try {
    const body = (await req.json()) as { code?: unknown } | null;
    if (typeof body?.code === 'string') {
      code = body.code;
    }
  } catch {
    return NextResponse.json(
      { error: 'Dữ liệu gửi lên không hợp lệ.' },
      { status: 400 },
    );
  }

  if (!isAccessCodeValid(code, secret)) {
    return NextResponse.json(
      { error: 'Mã truy cập không đúng.' },
      { status: 401 },
    );
  }

  const res = NextResponse.json({ unlocked: true }, { status: 200 });
  res.cookies.set(ACCESS_COOKIE_NAME, createAccessToken(secret), {
    ...COOKIE_BASE_OPTIONS,
    maxAge: 60 * 60 * 24 * 30,
  });
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ unlocked: false }, { status: 200 });
  res.cookies.set(ACCESS_COOKIE_NAME, '', {
    ...COOKIE_BASE_OPTIONS,
    maxAge: 0,
  });
  return res;
}
