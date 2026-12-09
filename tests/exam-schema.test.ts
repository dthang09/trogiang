import { describe, it, expect } from 'vitest';
import {
  parseNdjsonLines,
  QuestionSolutionSchema,
  SolveOptionsSchema,
  StreamEventSchema,
} from '@/lib/exam-schema';
import { buildExamSolverPrompt } from '@/lib/prompts/exam-solver';
import { resolveModelName, classifyGeminiError, getGeminiClient } from '@/lib/gemini';

describe('exam-schema & gemini helpers', () => {
  it('validates all 4 question types', () => {
    for (const type of ['mcq', 'true_false', 'short_answer', 'essay'] as const) {
      const parsed = QuestionSolutionSchema.safeParse({
        number: 'Câu 1',
        type,
        summary: 'Tính giới hạn',
        answer: 'A',
        guidingQuestions: ['Thay $x = 1$ vào mẫu số ta được gì?', '  '],
        steps: ['Bước 1: thay số'],
        teachingTip: 'Mẹo nhớ nhanh',
      });
      expect(parsed.success).toBe(true);
      if (parsed.success) {
        expect(parsed.data.guidingQuestions).toEqual([
          'Thay $x = 1$ vào mẫu số ta được gì?',
        ]);
      }
    }
  });

  it('includes guidingQuestions instruction in buildExamSolverPrompt', () => {
    const { systemInstruction } = buildExamSolverPrompt({
      grade: '11',
      studentLevel: 'very_weak',
      detailLevel: 'detailed',
      includeFormulaSheet: true,
    });
    expect(systemInstruction).toContain('guidingQuestions');
  });

  it('validates SolveOptionsSchema and StreamEventSchema variants', () => {
    expect(
      SolveOptionsSchema.safeParse({
        grade: '11',
        studentLevel: 'very_weak',
        detailLevel: 'detailed',
        includeFormulaSheet: true,
      }).success,
    ).toBe(true);

    expect(
      StreamEventSchema.safeParse({
        event: 'formula',
        data: { title: 'Cấp số cộng', content: '$u_n = u_1 + (n - 1)d$' },
      }).success,
    ).toBe(true);

    expect(StreamEventSchema.safeParse({ event: 'done', partial: true }).success).toBe(true);
    expect(
      StreamEventSchema.safeParse({
        event: 'error',
        code: 'RATE_LIMITED',
        message: 'Đang giới hạn',
      }).success,
    ).toBe(true);
  });

  it('parses complete NDJSON lines, keeps incomplete tail, skips fences, and counts invalid lines (Review Focus #5)', () => {
    const line1 = JSON.stringify({ event: 'meta', title: 'Đề Toán 11' });
    const badLine = '{not valid json';
    const invalidSchemaLine = JSON.stringify({ event: 'unknown', foo: 'bar' });
    const partialTail = '{"event":"question","data":{"number":"Câu 1"';
    const res = parseNdjsonLines(
      `\`\`\`json\n${line1}\n\n${badLine}\n${invalidSchemaLine}\n\`\`\`\n${partialTail}`,
    );
    expect(res.events).toHaveLength(1);
    expect(res.events[0].event).toBe('meta');
    expect(res.invalidLines).toBe(2);
    expect(res.remainder).toBe(partialTail);
  });

  it('repairs unescaped single-backslash LaTeX in NDJSON without dropping questions or corrupting \\frac/\\bar/\\neq', () => {
    const q1 =
      '{"event":"question","data":{"number":"Câu 1","type":"mcq","summary":"Tính $\\lim_{x \\to 0} \\frac{\\sin x}{\\sqrt{x+1}}$","answer":"$1$","steps":["Dùng $\\lim_{x \\to 0} \\frac{\\sin x}{x} = 1$"],"teachingTip":"Nhớ công thức giới hạn lượng giác"}}';
    const q7 =
      '{"event":"question","data":{"number":"Câu 7","type":"true_false","summary":"Khảo sát chiều cao cây keo","answer":"a:Đ, b:S, c:S, d:Đ","steps":["c) Tính trung bình: $\\bar{x} = \\frac{12.5(15)}{100} = 20.5 \\neq 22$ (Sai)."],"teachingTip":"Dùng giá trị đại diện"}}';

    // Simulate single-backslash LaTeX output from LLM
    const rawStream = `${q1.replace(/\\\\/g, '\\')}\n${q7.replace(/\\\\/g, '\\')}\n`;
    const res = parseNdjsonLines(rawStream);

    expect(res.invalidLines).toBe(0);
    expect(res.events).toHaveLength(2);
    if (res.events[0]?.event === 'question') {
      expect(res.events[0].data.summary).toContain('\\lim_{x \\to 0}');
      expect(res.events[0].data.summary).toContain('\\frac{\\sin x}{\\sqrt{x+1}}');
    }
    if (res.events[1]?.event === 'question') {
      expect(res.events[1].data.steps[0]).toContain('\\bar{x}');
      expect(res.events[1].data.steps[0]).toContain('\\frac{12.5(15)}{100}');
      expect(res.events[1].data.steps[0]).toContain('\\neq 22');
    }
  });

  it('accepts null for optional fields and normalizes them to undefined', () => {
    const parsedQ = QuestionSolutionSchema.safeParse({
      number: 'Câu 2',
      section: null,
      type: 'mcq',
      summary: 'Tìm tập xác định',
      answer: 'B',
      steps: ['Bước 1: đặt điều kiện'],
      teachingTip: 'Chú ý mẫu số khác 0',
      commonMistake: null,
      casioTip: null,
    });
    expect(parsedQ.success).toBe(true);
    if (parsedQ.success) {
      expect(parsedQ.data.section).toBeUndefined();
      expect(parsedQ.data.commonMistake).toBeUndefined();
      expect(parsedQ.data.casioTip).toBeUndefined();
    }

    const lines = [
      JSON.stringify({ event: 'meta', title: 'Đề kiểm tra', totalEstimated: null }),
      JSON.stringify({
        event: 'question',
        data: {
          number: 'Câu 1',
          section: null,
          type: 'short_answer',
          summary: 'Tính đạo hàm',
          answer: '2x',
          steps: ['Bước 1: áp dụng công thức'],
          teachingTip: 'Nhớ hạ số mũ',
          commonMistake: null,
          casioTip: null,
        },
      }),
      JSON.stringify({
        event: 'formula',
        data: { title: 'Đạo hàm lũy thừa', content: '$(x^n)\' = nx^{n-1}$', appliesTo: null },
      }),
      JSON.stringify({ event: 'done', partial: null }),
    ].join('\n');

    const res = parseNdjsonLines(`${lines}\n`);
    expect(res.invalidLines).toBe(0);
    expect(res.events).toHaveLength(4);
    expect(res.events[0]).toEqual({
      event: 'meta',
      title: 'Đề kiểm tra',
      totalEstimated: undefined,
    });
    if (res.events[1]?.event === 'question') {
      expect(res.events[1].data.section).toBeUndefined();
      expect(res.events[1].data.commonMistake).toBeUndefined();
      expect(res.events[1].data.casioTip).toBeUndefined();
    }
    if (res.events[2]?.event === 'formula') {
      expect(res.events[2].data.appliesTo).toBeUndefined();
    }
    expect(res.events[3]).toEqual({ event: 'done', partial: undefined });
  });

  it('returns empty remainder when NDJSON buffer ends with newline', () => {
    const line1 = JSON.stringify({ event: 'done' });
    const res = parseNdjsonLines(`${line1}\n`);
    expect(res.events).toHaveLength(1);
    expect(res.events[0]).toEqual({ event: 'done' });
    expect(res.remainder).toBe('');
    expect(res.invalidLines).toBe(0);
  });

  it('resolves default and overridden model env vars', () => {
    const prevFast = process.env.GEMINI_MODEL_FAST;
    const prevAlt = process.env.GEMINI_MODEL_ALT;
    delete process.env.GEMINI_MODEL_FAST;
    delete process.env.GEMINI_MODEL_ALT;
    expect(resolveModelName('fast')).toBe('gemini-3.1-flash-lite');
    expect(resolveModelName('alt')).toBe('gemini-4-hydrogen');
    process.env.GEMINI_MODEL_FAST = 'custom-fast';
    process.env.GEMINI_MODEL_ALT = 'custom-alt';
    expect(resolveModelName('fast')).toBe('custom-fast');
    expect(resolveModelName('alt')).toBe('custom-alt');
    if (prevFast !== undefined) process.env.GEMINI_MODEL_FAST = prevFast;
    else delete process.env.GEMINI_MODEL_FAST;
    if (prevAlt !== undefined) process.env.GEMINI_MODEL_ALT = prevAlt;
    else delete process.env.GEMINI_MODEL_ALT;
  });

  it('classifies 429 rate-limit and server errors clearly (Review Focus #2)', () => {
    const r = classifyGeminiError({ status: 429, message: 'RESOURCE_EXHAUSTED' });
    expect(r.code).toBe('RATE_LIMITED');
    expect(r.message).toContain('giới hạn');

    const rMsg = classifyGeminiError(new Error('Quota exceeded for quota metric'));
    expect(rMsg.code).toBe('RATE_LIMITED');

    const rServer = classifyGeminiError(new Error('Network failure'));
    expect(rServer.code).toBe('SERVER_ERROR');

    const r503 = classifyGeminiError({ status: 503, message: 'ServiceUnavailable' });
    expect(r503.code).toBe('RATE_LIMITED');
    expect(r503.message).toContain('503');

    const r404 = classifyGeminiError({ status: 404, message: 'models/foo is not found' });
    expect(r404.code).toBe('SERVER_ERROR');
    expect(r404.message).toContain('404');
  });

  it('throws clear error when GEMINI_API_KEY is missing', () => {
    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    expect(() => getGeminiClient()).toThrow(/GEMINI_API_KEY/);
    if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
    else delete process.env.GEMINI_API_KEY;
  });

  it('prompt enforces pedagogical integrity and NDJSON output format', () => {
    const { systemInstruction, userPrompt } = buildExamSolverPrompt({
      grade: '11',
      studentLevel: 'very_weak',
      detailLevel: 'detailed',
      includeFormulaSheet: true,
    });
    expect(systemInstruction).toContain('NDJSON');
    expect(systemInstruction).toContain('VAK');
    expect(userPrompt).toContain('11');
    expect(userPrompt).toContain('formula');
  });
});
