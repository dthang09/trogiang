import { describe, it, expect, afterEach, vi, beforeEach } from 'vitest';
import * as geminiModule from '@/lib/gemini';
import { POST } from '@/app/api/solve/route';
import { validateSolveRequest } from '@/lib/solve-validation';
import { createAccessToken } from '@/lib/auth';
import type { StreamEvent } from '@/lib/exam-schema';

const baseOptions = {
  grade: '11',
  studentLevel: 'very_weak' as const,
  detailLevel: 'detailed' as const,
  includeFormulaSheet: true,
};

function makeAuthRequest(body: unknown): Request {
  const token = createAccessToken(process.env.ACCESS_CODE || 'secret');
  return new Request('http://localhost/api/solve', {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie: `tg_access=${token}` },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

async function readNdjsonEvents(res: Response): Promise<StreamEvent[]> {
  const text = await res.text();
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => JSON.parse(line) as StreamEvent);
}

describe('POST /api/solve', () => {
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
      new Request('http://localhost/api/solve', { method: 'POST', body: '{}' }),
    );
    expect(res.status).toBe(401);
  });

  it('returns 400 on invalid JSON body', async () => {
    process.env.ACCESS_CODE = 'secret';
    const res = await POST(makeAuthRequest('{bad-json'));
    expect(res.status).toBe(400);
  });

  it('rejects > 10 images, mixed PDF+images, > 1 PDF, empty files, and unsupported mime types (Review Focus #3)', () => {
    const elevenImages = Array.from({ length: 11 }, (_, i) => ({
      name: `${i}.jpg`,
      mimeType: 'image/jpeg',
      dataBase64: 'AAAA',
    }));
    const r1 = validateSolveRequest({
      files: elevenImages,
      options: baseOptions,
      modelChoice: 'fast',
    });
    expect(r1.ok).toBe(false);
    if (!r1.ok) expect(r1.status).toBe(400);

    const r2 = validateSolveRequest({
      files: [{ name: 'a.txt', mimeType: 'text/plain', dataBase64: 'AAAA' }],
      options: baseOptions,
      modelChoice: 'fast',
    });
    expect(r2.ok).toBe(false);
    if (!r2.ok) expect(r2.status).toBe(400);

    const r3 = validateSolveRequest({
      files: [
        { name: 'a.pdf', mimeType: 'application/pdf', dataBase64: 'AAAA' },
        { name: 'b.jpg', mimeType: 'image/jpeg', dataBase64: 'AAAA' },
      ],
      options: baseOptions,
      modelChoice: 'fast',
    });
    expect(r3.ok).toBe(false);
    if (!r3.ok) expect(r3.status).toBe(400);

    const r4 = validateSolveRequest({
      files: [
        { name: 'a.pdf', mimeType: 'application/pdf', dataBase64: 'AAAA' },
        { name: 'b.pdf', mimeType: 'application/pdf', dataBase64: 'AAAA' },
      ],
      options: baseOptions,
      modelChoice: 'fast',
    });
    expect(r4.ok).toBe(false);
    if (!r4.ok) expect(r4.status).toBe(400);

    const r5 = validateSolveRequest({
      files: [],
      options: baseOptions,
      modelChoice: 'fast',
    });
    expect(r5.ok).toBe(false);
    if (!r5.ok) expect(r5.status).toBe(400);
  });

  it('rejects payloads whose decoded bytes exceed 3 MB with 413 (Review Focus #3)', async () => {
    process.env.ACCESS_CODE = 'secret';
    const bigBase64 = 'A'.repeat(4_200_000); // ~3.15 MB decoded
    const req = makeAuthRequest({
      files: [{ name: 'big.pdf', mimeType: 'application/pdf', dataBase64: bigBase64 }],
      options: baseOptions,
      modelChoice: 'fast',
    });
    const res = await POST(req);
    expect(res.status).toBe(413);
  });

  it('returns 503 when GEMINI_API_KEY is missing', async () => {
    process.env.ACCESS_CODE = 'secret';
    delete process.env.GEMINI_API_KEY;
    const res = await POST(
      makeAuthRequest({
        files: [{ name: 'page1.png', mimeType: 'image/png', dataBase64: 'AAAA' }],
        options: baseOptions,
        modelChoice: 'fast',
      }),
    );
    expect(res.status).toBe(503);
  });

  it('streams NDJSON events from Gemini chunks including trailing remainder flush', async () => {
    process.env.ACCESS_CODE = 'secret';
    vi.spyOn(geminiModule, 'getGeminiClient').mockReturnValue({
      models: {
        generateContentStream: vi.fn().mockResolvedValue(
          (async function* () {
            yield { text: '{"event":"meta","title":"Đề Toán 11"}\n{"event":"ques' };
            yield {
              text:
                'tion","data":{"number":"Câu 1","type":"mcq","summary":"Tính giới hạn","answer":"A","steps":["Bước 1: Thay số"],"teachingTip":"Nhắc lại quy tắc"}}\n{"event":"done"}',
            };
          })(),
        ),
      },
    } as never);

    const res = await POST(
      makeAuthRequest({
        files: [{ name: 'page1.png', mimeType: 'image/png', dataBase64: 'AAAA' }],
        options: baseOptions,
        modelChoice: 'fast',
      }),
    );

    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/x-ndjson');
    const events = await readNdjsonEvents(res);
    expect(events.map((e) => e.event)).toEqual(['meta', 'question', 'done']);
  });

  it('streams RATE_LIMITED error cleanly on Gemini 429 (Review Focus #2)', async () => {
    process.env.ACCESS_CODE = 'secret';
    vi.spyOn(geminiModule, 'getGeminiClient').mockReturnValue({
      models: {
        generateContentStream: vi
          .fn()
          .mockRejectedValue({ status: 429, message: 'RESOURCE_EXHAUSTED' }),
      },
    } as never);

    const res = await POST(
      makeAuthRequest({
        files: [{ name: 'page1.png', mimeType: 'image/png', dataBase64: 'AAAA' }],
        options: baseOptions,
        modelChoice: 'alt',
      }),
    );

    expect(res.status).toBe(200);
    const events = await readNdjsonEvents(res);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ event: 'error', code: 'RATE_LIMITED' });
  });

  it('emits done with partial: true when stream ends with unparsed remainder after questions (Review Focus #5)', async () => {
    process.env.ACCESS_CODE = 'secret';
    vi.spyOn(geminiModule, 'getGeminiClient').mockReturnValue({
      models: {
        generateContentStream: vi.fn().mockResolvedValue(
          (async function* () {
            yield {
              text:
                '{"event":"question","data":{"number":"Câu 1","type":"short_answer","summary":"Tính x","answer":"2","steps":["Bước 1"],"teachingTip":"Gợi ý"}}\n{"event":"question","data":{"truncated":',
            };
          })(),
        ),
      },
    } as never);

    const res = await POST(
      makeAuthRequest({
        files: [{ name: 'page1.png', mimeType: 'image/png', dataBase64: 'AAAA' }],
        options: baseOptions,
        modelChoice: 'fast',
      }),
    );

    const events = await readNdjsonEvents(res);
    expect(events).toHaveLength(2);
    expect(events[0]?.event).toBe('question');
    expect(events[1]).toEqual({ event: 'done', partial: true });
  });

  it('emits INVALID_OUTPUT when stream yields zero questions and invalid lines (Review Focus #5)', async () => {
    process.env.ACCESS_CODE = 'secret';
    vi.spyOn(geminiModule, 'getGeminiClient').mockReturnValue({
      models: {
        generateContentStream: vi.fn().mockResolvedValue(
          (async function* () {
            yield { text: 'Xin lỗi, tôi không thể đọc đề này.\n{bad json' };
          })(),
        ),
      },
    } as never);

    const res = await POST(
      makeAuthRequest({
        files: [{ name: 'page1.png', mimeType: 'image/png', dataBase64: 'AAAA' }],
        options: baseOptions,
        modelChoice: 'fast',
      }),
    );

    const events = await readNdjsonEvents(res);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ event: 'error', code: 'INVALID_OUTPUT' });
  });

  it('emits INVALID_OUTPUT when stream yields zero questions and zero invalid lines (empty EOF)', async () => {
    process.env.ACCESS_CODE = 'secret';
    vi.spyOn(geminiModule, 'getGeminiClient').mockReturnValue({
      models: {
        generateContentStream: vi.fn().mockResolvedValue(
          (async function* () {
            yield { text: '' };
          })(),
        ),
      },
    } as never);

    const res = await POST(
      makeAuthRequest({
        files: [{ name: 'page1.png', mimeType: 'image/png', dataBase64: 'AAAA' }],
        options: baseOptions,
        modelChoice: 'fast',
      }),
    );

    const events = await readNdjsonEvents(res);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ event: 'error', code: 'INVALID_OUTPUT' });
  });
});
