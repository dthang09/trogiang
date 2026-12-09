import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAccessToken } from '@/lib/auth';
import * as geminiJsonModule from '@/lib/gemini-json';
import type { HintLadder } from '@/lib/phase2-schemas';
import { POST } from '@/app/api/hints/route';

function makeAuthRequest(body: unknown): Request {
  const token = createAccessToken(process.env.ACCESS_CODE || 'secret');
  return new Request('http://localhost/api/hints', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      cookie: `tg_access=${token}`,
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

const validBaseBody = {
  problemText: 'Giải phương trình $x^2 - 5x + 6 = 0$',
  files: [],
  grade: '10',
  studentLevel: 'very_weak' as const,
  modelChoice: 'fast' as const,
};

describe('POST /api/hints', () => {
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
      new Request('http://localhost/api/hints', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(validBaseBody),
      }),
    );
    expect(res.status).toBe(401);
  });

  it('returns 400 on malformed JSON or empty input (neither text nor files)', async () => {
    process.env.ACCESS_CODE = 'secret';

    const malformedRes = await POST(makeAuthRequest('{bad-json'));
    expect(malformedRes.status).toBe(400);

    const emptyRes = await POST(
      makeAuthRequest({
        ...validBaseBody,
        problemText: '   ',
        files: [],
      }),
    );
    expect(emptyRes.status).toBe(400);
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

  it('returns 200 with parsed HintLadder JSON on mocked success', async () => {
    process.env.ACCESS_CODE = 'secret';
    const mockLadder: HintLadder = {
      problemSummary: 'Giải phương trình bậc hai $x^2 - 5x + 6 = 0$.',
      hints: [
        {
          level: 1,
          title: 'Nhận dạng phương trình',
          hint: 'Đây là phương trình bậc hai dạng $ax^2 + bx + c = 0$.',
          guidingQuestion: 'Hệ số $a, b, c$ là bao nhiêu?',
        },
        {
          level: 2,
          title: 'Tính biệt thức $\\Delta$',
          hint: 'Áp dụng công thức $\\Delta = b^2 - 4ac$.',
        },
      ],
      finalSolution: {
        answer: '$x = 2$ hoặc $x = 3$',
        steps: [
          'Bước 1: $\\Delta = (-5)^2 - 4\\cdot 1\\cdot 6 = 1 > 0$.',
          'Bước 2: Suy ra $x_1 = 2$, $x_2 = 3$.',
        ],
        casioTip: 'Bấm MENU 9 → 2 → 2 nhập 1, -5, 6.',
      },
    };

    const spy = vi
      .spyOn(geminiJsonModule, 'runGeminiJsonTool')
      .mockResolvedValue({ ok: true, data: mockLadder });

    const res = await POST(makeAuthRequest(validBaseBody));
    expect(res.status).toBe(200);
    const json = (await res.json()) as HintLadder;
    expect(json).toEqual(mockLadder);
    expect(spy).toHaveBeenCalledOnce();
  });
});
