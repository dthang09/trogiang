import { describe, it, expect, afterEach, vi } from 'vitest';
import { splitTextForTts } from '@/lib/tts-chunks';
import { POST } from '@/app/api/video/tts/route';
import { createAccessToken } from '@/lib/auth';

describe('splitTextForTts', () => {
  it('returns single chunk for short Vietnamese text and splits long text cleanly', () => {
    expect(splitTextForTts('Xin chào các em.', 180)).toEqual(['Xin chào các em.']);
    const long =
      'Bước một, ta xác định số cạnh của đáy bát giác là tám cạnh. Bước hai, áp dụng công thức số mặt bằng n cộng một nên có chín mặt. Bước ba, số cạnh bằng hai lần n nên có mười sáu cạnh.';
    const parts = splitTextForTts(long, 80);
    expect(parts.length).toBeGreaterThanOrEqual(2);
    for (const p of parts) {
      expect(p.length).toBeLessThanOrEqual(80);
    }
  });
});

describe('POST /api/video/tts', () => {
  const prevCode = process.env.ACCESS_CODE;
  const origFetch = globalThis.fetch;

  afterEach(() => {
    if (prevCode !== undefined) process.env.ACCESS_CODE = prevCode;
    else delete process.env.ACCESS_CODE;
    globalThis.fetch = origFetch;
  });

  it('returns 401 when unauthenticated', async () => {
    process.env.ACCESS_CODE = 'secret';
    const res = await POST(
      new Request('http://localhost/api/video/tts', {
        method: 'POST',
        body: JSON.stringify({ text: 'Xin chào' }),
      }),
    );
    expect(res.status).toBe(401);
  });

  it('returns 400 on empty or oversized text', async () => {
    process.env.ACCESS_CODE = 'secret';
    const token = createAccessToken('secret');

    const emptyRes = await POST(
      new Request('http://localhost/api/video/tts', {
        method: 'POST',
        headers: { cookie: `tg_access=${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ text: '   ' }),
      }),
    );
    expect(emptyRes.status).toBe(400);

    const longRes = await POST(
      new Request('http://localhost/api/video/tts', {
        method: 'POST',
        headers: { cookie: `tg_access=${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ text: 'a'.repeat(2001) }),
      }),
    );
    expect(longRes.status).toBe(400);
  });

  it('returns audio/mpeg bytes on mocked upstream Vietnamese TTS success', async () => {
    process.env.ACCESS_CODE = 'secret';
    const token = createAccessToken('secret');
    const fakeMp3 = new Uint8Array([0xff, 0xf3, 0x84, 0xc4]);

    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(fakeMp3, { status: 200, headers: { 'content-type': 'audio/mpeg' } }),
    );

    const res = await POST(
      new Request('http://localhost/api/video/tts', {
        method: 'POST',
        headers: { cookie: `tg_access=${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ text: 'Xin chào các em lớp 11.' }),
      }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('audio/mpeg');
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect(bytes).toEqual(fakeMp3);
  });
});
