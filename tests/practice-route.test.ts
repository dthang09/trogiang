import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAccessToken } from '@/lib/auth';
import * as geminiJsonModule from '@/lib/gemini-json';
import type { PracticeSheet } from '@/lib/phase2-schemas';
import { POST } from '@/app/api/practice/route';

function makeAuthRequest(body: unknown): Request {
  const token = createAccessToken(process.env.ACCESS_CODE || 'secret');
  return new Request('http://localhost/api/practice', {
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
  problemCount: 5 as const,
  includeWorkedExample: true,
};

const mockPracticeSheet: PracticeSheet = {
  title: 'Phiếu luyện tập phương trình bậc hai',
  topic: 'Phương trình bậc hai một ẩn',
  workedExample: {
    problem: 'Giải phương trình $x^2 - 3x + 2 = 0$.',
    steps: [
      'Bước 1: Xác định hệ số $a = 1$, $b = -3$, $c = 2$.',
      'Bước 2: Tính $\\Delta = (-3)^2 - 4\\cdot 1\\cdot 2 = 1 > 0$.',
      'Bước 3: Suy ra $x_1 = 1$, $x_2 = 2$.',
    ],
    note: 'Luôn kiểm tra lại dấu của $b$.',
  },
  fadedExample: {
    problem: 'Giải phương trình $x^2 - 4x + 3 = 0$.',
    partialSteps: [
      'Bước 1: Xác định $a = 1$, $b = -4$, $c = 3$.',
      'Bước 2: Tính $\\Delta = \\ldots$',
    ],
    blankPrompt: 'Hãy tính $\\Delta$ và suy ra hai nghiệm $x_1, x_2$.',
    answer: '$\\Delta = 4$, nghiệm $x_1 = 1$, $x_2 = 3$.',
  },
  problems: [
    {
      number: 'Bài 1',
      difficulty: 'easy',
      problem: 'Giải phương trình $x^2 - 7x + 10 = 0$.',
      answer: '$x = 2$ hoặc $x = 5$',
      shortSolution: '$\\Delta = 9 > 0 \\Rightarrow x_1 = 2, x_2 = 5$.',
    },
    {
      number: 'Bài 2',
      difficulty: 'medium',
      problem: 'Giải phương trình $2x^2 - 5x + 2 = 0$.',
      answer: '$x = \\frac{1}{2}$ hoặc $x = 2$',
      shortSolution: '$\\Delta = 9 > 0 \\Rightarrow x_1 = \\frac{1}{2}, x_2 = 2$.',
    },
    {
      number: 'Bài 3',
      difficulty: 'stretch',
      problem: 'Tìm $m$ để $x^2 - 2x + m = 0$ có hai nghiệm phân biệt.',
      answer: '$m < 1$',
      shortSolution: "$\\Delta' = 1 - m > 0 \\Leftrightarrow m < 1$.",
    },
  ],
};

describe('POST /api/practice', () => {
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
      new Request('http://localhost/api/practice', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(validBaseBody),
      }),
    );
    expect(res.status).toBe(401);
  });

  it('returns 400 on invalid problemCount (e.g. 4 or 12) and on empty input', async () => {
    process.env.ACCESS_CODE = 'secret';

    const malformedRes = await POST(makeAuthRequest('{bad-json'));
    expect(malformedRes.status).toBe(400);

    const count4Res = await POST(
      makeAuthRequest({
        ...validBaseBody,
        problemCount: 4,
      }),
    );
    expect(count4Res.status).toBe(400);

    const count12Res = await POST(
      makeAuthRequest({
        ...validBaseBody,
        problemCount: 12,
      }),
    );
    expect(count12Res.status).toBe(400);

    const badIncludeRes = await POST(
      makeAuthRequest({
        ...validBaseBody,
        includeWorkedExample: 'yes',
      }),
    );
    expect(badIncludeRes.status).toBe(400);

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

  it('returns 200 with parsed PracticeSheet JSON on mocked success and defaults problemCount/includeWorkedExample', async () => {
    process.env.ACCESS_CODE = 'secret';
    const spy = vi
      .spyOn(geminiJsonModule, 'runGeminiJsonTool')
      .mockResolvedValue({ ok: true, data: mockPracticeSheet });

    const { problemCount: _pc, includeWorkedExample: _iwe, ...omittedOptionsBody } =
      validBaseBody;
    const res = await POST(makeAuthRequest(omittedOptionsBody));
    expect(res.status).toBe(200);
    const json = (await res.json()) as PracticeSheet;
    expect(json).toEqual(mockPracticeSheet);
    expect(spy).toHaveBeenCalledOnce();
    const callArgs = spy.mock.calls[0]?.[0];
    expect(callArgs?.userPrompt).toContain('đúng 5 bài tập');
    expect(callArgs?.userPrompt).toContain('Có, tạo đầy đủ cả workedExample và fadedExample.');
  });
});
