import { describe, it, expect, afterEach, vi } from 'vitest';
import { splitTextForTts } from '@/lib/tts-chunks';
import { pcm16ToWav } from '@/lib/gemini-tts.mjs';
import { POST } from '@/app/api/video/tts/route';
import { createAccessToken } from '@/lib/auth';

describe('pcm16ToWav', () => {
  it('wraps raw PCM16 bytes in a valid 44-byte RIFF/WAVE header', () => {
    const pcm = new Uint8Array([0x01, 0x02, 0x03, 0x04]);
    const wav = pcm16ToWav(pcm, 24000, 1);
    expect(wav.byteLength).toBe(48);
    expect(Buffer.from(wav.subarray(0, 4)).toString('ascii')).toBe('RIFF');
    expect(Buffer.from(wav.subarray(8, 12)).toString('ascii')).toBe('WAVE');
    expect(Array.from(wav.subarray(44))).toEqual([0x01, 0x02, 0x03, 0x04]);
  });
});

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
  const prevGeminiKey = process.env.GEMINI_API_KEY;
  const origFetch = globalThis.fetch;

  afterEach(() => {
    if (prevCode !== undefined) process.env.ACCESS_CODE = prevCode;
    else delete process.env.ACCESS_CODE;
    if (prevGeminiKey !== undefined) process.env.GEMINI_API_KEY = prevGeminiKey;
    else delete process.env.GEMINI_API_KEY;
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

  it('returns Gemini Native TTS WAV when GEMINI_API_KEY succeeds', async () => {
    process.env.ACCESS_CODE = 'secret';
    process.env.GEMINI_API_KEY = 'fake-gemini-key';
    const token = createAccessToken('secret');
    const pcmB64 = Buffer.from([0x10, 0x20, 0x30, 0x40]).toString('base64');

    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ inlineData: { mimeType: 'audio/L16;rate=24000', data: pcmB64 } }],
              },
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    );

    const res = await POST(
      new Request('http://localhost/api/video/tts', {
        method: 'POST',
        headers: { cookie: `tg_access=${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ text: 'Xin chào các em lớp 11.', voice: 'female' }),
      }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('audio/wav');
    expect(res.headers.get('x-tts-provider')).toBe('gemini');
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect(Buffer.from(bytes.subarray(0, 4)).toString('ascii')).toBe('RIFF');
  });

  it('falls back to audio/mpeg when Gemini TTS is unavailable or unset', async () => {
    process.env.ACCESS_CODE = 'secret';
    delete process.env.GEMINI_API_KEY;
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
    expect(res.headers.get('x-tts-provider')).toBe('fallback');
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect(bytes).toEqual(fakeMp3);
  });
});
