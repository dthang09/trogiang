import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAccessToken } from '@/lib/auth';
import * as geminiJsonModule from '@/lib/gemini-json';
import type { ErrorAnalysis } from '@/lib/phase2-schemas';
import { POST } from '@/app/api/analyze-errors/route';

function makeAuthRequest(body: unknown): Request {
  const token = createAccessToken(process.env.ACCESS_CODE || 'secret');
  return new Request('http://localhost/api/analyze-errors', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      cookie: `tg_access=${token}`,
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

const sampleFile = {
  name: 'bai-lam-hs.png',
  mimeType: 'image/png',
  dataBase64: 'AAAA',
};

const validBaseBody = {
  problemText: 'Giải phương trình $x^2 - 5x + 6 = 0$',
  files: [sampleFile],
  grade: '10',
  studentLevel: 'very_weak' as const,
  modelChoice: 'fast' as const,
  privacyConfirmed: true,
};

describe('POST /api/analyze-errors', () => {
  const prevCode = process.env.ACCESS_CODE;
  const prevKey = process.env.GEMINI_API_KEY;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    if (prevCode !== undefined) process.env.ACCESS_CODE = prevCode;
    else delete process.env.ACCESS_CODE;
    if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
    else delete process.env.GEMINI_API_KEY;
  });

  it('returns 401 when unauthenticated', async () => {
    process.env.ACCESS_CODE = 'secret';
    const res = await POST(
      new Request('http://localhost/api/analyze-errors', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(validBaseBody),
      }),
    );
    expect(res.status).toBe(401);
  });

  it('returns 400 on malformed JSON body', async () => {
    process.env.ACCESS_CODE = 'secret';
    const res = await POST(makeAuthRequest('{bad-json'));
    expect(res.status).toBe(400);
  });

  it('returns 400 when privacyConfirmed is false or missing (Review Focus #2)', async () => {
    process.env.ACCESS_CODE = 'secret';

    const falseRes = await POST(
      makeAuthRequest({
        ...validBaseBody,
        privacyConfirmed: false,
      }),
    );
    expect(falseRes.status).toBe(400);

    const { privacyConfirmed: _omitted, ...missingPrivacyBody } = validBaseBody;
    const missingRes = await POST(makeAuthRequest(missingPrivacyBody));
    expect(missingRes.status).toBe(400);
  });

  it('returns 400 when files is empty even if problemText is provided', async () => {
    process.env.ACCESS_CODE = 'secret';
    const res = await POST(
      makeAuthRequest({
        ...validBaseBody,
        files: [],
        problemText: 'Giải phương trình $x^2 - 5x + 6 = 0$',
      }),
    );
    expect(res.status).toBe(400);
  });

  it('returns 413 when decoded file size exceeds 3 MB (Review Focus #3)', async () => {
    process.env.ACCESS_CODE = 'secret';
    const bigBase64 = 'A'.repeat(4_200_000); // ~3.15 MB decoded
    const res = await POST(
      makeAuthRequest({
        ...validBaseBody,
        files: [
          {
            name: 'bai-lam-qua-lon.png',
            mimeType: 'image/png',
            dataBase64: bigBase64,
          },
        ],
      }),
    );
    expect(res.status).toBe(413);
  });

  it('returns 429 with code RATE_LIMITED when runGeminiJsonTool returns a rate-limit error (Review Focus #4)', async () => {
    process.env.ACCESS_CODE = 'secret';
    vi.spyOn(geminiJsonModule, 'runGeminiJsonTool').mockResolvedValue({
      ok: false,
      status: 429,
      code: 'RATE_LIMITED',
      error: 'API Gemini đang quá tải hoặc vượt giới hạn (429).',
    });

    const res = await POST(makeAuthRequest(validBaseBody));
    expect(res.status).toBe(429);
    const json = (await res.json()) as { code?: string; error?: string };
    expect(json.code).toBe('RATE_LIMITED');
    expect(json.error).toBeTruthy();
  });

  it('returns 200 with parsed ErrorAnalysis JSON on mocked success', async () => {
    process.env.ACCESS_CODE = 'secret';
    const mockAnalysis: ErrorAnalysis = {
      studentWorkSummary:
        'Học sinh đã xác định đúng hệ số $a, b, c$ và lập được biệt thức $\\Delta$, nhưng nhầm dấu khi thế $-b$.',
      strengths: [
        'Biết xác định đúng hệ số $a = 1$, $b = -5$, $c = 6$.',
        'Nhớ đúng công thức $\\Delta = b^2 - 4ac$.',
      ],
      errors: [
        {
          location: 'Dòng 3 — bước tính nghiệm',
          category: 'calculation',
          whatWentWrong:
            'Học sinh viết $x_1 = \\frac{-5 + 1}{2}$ thay vì $\\frac{-(-5) + 1}{2}$, bị quên dấu trừ của $-b$.',
          howToExplain:
            'Nhắc HS viết công thức $x = \\frac{-b \\pm \\sqrt{\\Delta}}{2a}$ ra nháp trước, sau đó thay $b = -5$ vào ngoặc: $-(-5) = 5$.',
        },
      ],
      remedialProblems: [
        {
          problem: 'Giải phương trình $x^2 - 3x + 2 = 0$.',
          focus: 'Luyện thay đúng dấu $-b$ khi $b < 0$',
          answer: '$x = 1$ hoặc $x = 2$',
        },
        {
          problem: 'Giải phương trình $x^2 - 7x + 10 = 0$.',
          focus: 'Củng cố tính $\\Delta$ và tính nghiệm có hệ số $b$ âm',
          answer: '$x = 2$ hoặc $x = 5$',
        },
      ],
    };

    const spy = vi
      .spyOn(geminiJsonModule, 'runGeminiJsonTool')
      .mockResolvedValue({ ok: true, data: mockAnalysis });

    const res = await POST(makeAuthRequest(validBaseBody));
    expect(res.status).toBe(200);
    const json = (await res.json()) as ErrorAnalysis;
    expect(json).toEqual(mockAnalysis);
    expect(spy).toHaveBeenCalledOnce();
  });
});
