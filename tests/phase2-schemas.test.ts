import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as geminiModule from '@/lib/gemini';
import { runGeminiJsonTool } from '@/lib/gemini-json';
import {
  ErrorAnalysisSchema,
  HintCollectionSchema,
  HintLadderSchema,
  PracticeSheetSchema,
  parseGeminiJson,
  validateToolInput,
} from '@/lib/phase2-schemas';
import {
  buildErrorAnalysisPrompt,
  buildHintLadderPrompt,
  buildPracticeSheetPrompt,
} from '@/lib/prompts/phase2-tools';

describe('phase2-schemas: parseGeminiJson & Zod schemas', () => {
  it('strips ```json fences and parses HintLadderSchema with null optional fields', () => {
    const raw = [
      '```json',
      JSON.stringify({
        problemSummary: 'Giải phương trình $x^2 - 5x + 6 = 0$',
        hints: [
          {
            level: 1,
            title: 'Nhận dạng phương trình',
            hint: 'Đây là phương trình bậc hai một ẩn $ax^2 + bx + c = 0$.',
            guidingQuestion: null,
          },
          {
            level: 2,
            title: 'Tính biệt thức',
            hint: 'Tính $\\Delta = b^2 - 4ac$.',
            guidingQuestion: 'Hệ số $a, b, c$ bằng bao nhiêu?',
          },
        ],
        finalSolution: {
          answer: '$x = 2$ hoặc $x = 3$',
          steps: ['Bước 1: Tính $\\Delta = 1 > 0$', 'Bước 2: Suy ra 2 nghiệm'],
          casioTip: null,
        },
      }),
      '```',
    ].join('\n');

    const res = parseGeminiJson(raw, HintLadderSchema);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.hints).toHaveLength(2);
      expect(res.data.hints[0]?.guidingQuestion).toBeUndefined();
      expect(res.data.hints[1]?.guidingQuestion).toBe('Hệ số $a, b, c$ bằng bao nhiêu?');
      expect(res.data.finalSolution.casioTip).toBeUndefined();
    }
  });

  it('parses PracticeSheetSchema and normalizes null workedExample, fadedExample, and note', () => {
    const raw = JSON.stringify({
      title: 'Phiếu luyện tập Đạo hàm',
      topic: 'Đạo hàm cơ bản',
      workedExample: {
        problem: 'Tính đạo hàm $y = x^3$',
        steps: ['Áp dụng $(x^n)\' = nx^{n-1}$'],
        note: null,
      },
      fadedExample: null,
      problems: [
        {
          number: 'Bài 1',
          difficulty: 'easy',
          problem: 'Tính $y\'$ của $y = x^2$',
          answer: '$2x$',
          shortSolution: 'Áp dụng công thức lũy thừa.',
        },
      ],
    });

    const res = parseGeminiJson(raw, PracticeSheetSchema);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.workedExample?.note).toBeUndefined();
      expect(res.data.fadedExample).toBeUndefined();
      expect(res.data.problems).toHaveLength(1);
    }

    const noWorked = JSON.stringify({
      title: 'Phiếu 2',
      topic: 'Giới hạn',
      workedExample: null,
      fadedExample: null,
      problems: [
        {
          number: 'Bài 1',
          difficulty: 'medium',
          problem: 'Tính $\\lim_{x \\to 1} (x+1)$',
          answer: '$2$',
          shortSolution: 'Thay $x = 1$.',
        },
      ],
    });
    const res2 = parseGeminiJson(noWorked, PracticeSheetSchema);
    expect(res2.ok).toBe(true);
    if (res2.ok) {
      expect(res2.data.workedExample).toBeUndefined();
    }
  });

  it('parses ErrorAnalysisSchema correctly', () => {
    const raw = JSON.stringify({
      studentWorkSummary: 'Học sinh giải đúng bước đặt điều kiện nhưng sai dấu khi chuyển vế.',
      errors: [
        {
          location: 'Dòng 3',
          category: 'calculation',
          whatWentWrong: 'Chuyển $+3$ sang vế phải nhưng quên đổi dấu thành $-3$.',
          howToExplain: 'Nhắc quy tắc cân bằng hai vế hoặc đổi dấu khi chuyển vế.',
        },
      ],
      strengths: ['Nhận diện đúng dạng bài và viết đủ điều kiện xác định.'],
      remedialProblems: [
        {
          problem: 'Giải phương trình $2x + 5 = 11$',
          focus: 'Luyện kỹ năng chuyển vế đổi dấu',
          answer: '$x = 3$',
        },
      ],
    });

    const res = parseGeminiJson(raw, ErrorAnalysisSchema);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.errors[0]?.category).toBe('calculation');
      expect(res.data.remedialProblems).toHaveLength(1);
    }
  });

  it('returns { ok: false } on invalid JSON or schema mismatch without mentioning AI', () => {
    const empty = parseGeminiJson('', HintLadderSchema);
    const bad = parseGeminiJson('{not valid json', HintLadderSchema);
    const mismatch = parseGeminiJson(JSON.stringify({ problemSummary: 'Thiếu hints' }), HintLadderSchema);

    for (const r of [empty, bad, mismatch]) {
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).not.toMatch(/\bAI\b/i);
    }
  });

  it('recovers JSON containing unescaped LaTeX backslashes like \\sqrt and \\lim', () => {
    const rawWithLatexEscapes = `{
      "problemSummary": "Tính $\\lim_{x \\to 1} \\sqrt{x^2 + 3}$",
      "hints": [
        { "level": 1, "title": "Bước 1", "hint": "Thay $x = 1$ vào $\\sqrt{x^2 + 3}$." },
        { "level": 2, "title": "Bước 2", "hint": "Tính $\\vec{AB} \\cdot \\vec{AC}$." }
      ],
      "finalSolution": { "answer": "$2$", "steps": ["Thay trực tiếp: $\\sqrt{1+3} = 2$."] }
    }`.replace(/\\\\/g, '\\');

    const res = parseGeminiJson(rawWithLatexEscapes, HintLadderSchema);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.hints).toHaveLength(2);
    }
  });
});

describe('phase2-schemas: validateToolInput', () => {
  const validBase = {
    grade: '11',
    studentLevel: 'very_weak' as const,
    modelChoice: 'fast' as const,
  };

  const validFile = {
    name: 'bai-lam.png',
    mimeType: 'image/png' as const,
    dataBase64: 'AAAA',
  };

  it('rejects empty problemText and empty files with 400 (Review Focus #3)', () => {
    const r1 = validateToolInput({ ...validBase, problemText: '', files: [] });
    expect(r1.ok).toBe(false);
    if (!r1.ok) expect(r1.status).toBe(400);

    const r2 = validateToolInput({ ...validBase, problemText: '   ' });
    expect(r2.ok).toBe(false);
    if (!r2.ok) expect(r2.status).toBe(400);
  });

  it('rejects decoded files exceeding 3 MB with 413 (Review Focus #3)', () => {
    const bigBase64 = 'A'.repeat(4_200_000);
    const res = validateToolInput({
      ...validBase,
      files: [{ name: 'big.pdf', mimeType: 'application/pdf', dataBase64: bigBase64 }],
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.status).toBe(413);
  });

  it('rejects requirePrivacy: true without privacyConfirmed: true with 400 (Review Focus #2)', () => {
    const r1 = validateToolInput(
      { ...validBase, files: [validFile], privacyConfirmed: false },
      { requireFiles: true, requirePrivacy: true },
    );
    expect(r1.ok).toBe(false);
    if (!r1.ok) expect(r1.status).toBe(400);

    const r2 = validateToolInput(
      { ...validBase, files: [validFile] },
      { requireFiles: true, requirePrivacy: true },
    );
    expect(r2.ok).toBe(false);
    if (!r2.ok) expect(r2.status).toBe(400);
  });

  it('rejects requireFiles: true when files is empty even with problemText', () => {
    const res = validateToolInput(
      { ...validBase, problemText: 'Ghi chú giáo viên', files: [], privacyConfirmed: true },
      { requireFiles: true, requirePrivacy: true },
    );
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.status).toBe(400);
  });

  it('rejects invalid file MIME type or > 10 images via reused Phase 1 rules', () => {
    const badMime = validateToolInput({
      ...validBase,
      files: [{ name: 'x.txt', mimeType: 'text/plain', dataBase64: 'AAAA' }],
    });
    expect(badMime.ok).toBe(false);
    if (!badMime.ok) expect(badMime.status).toBe(400);

    const elevenImages = Array.from({ length: 11 }, (_, i) => ({
      name: `${i}.png`,
      mimeType: 'image/png',
      dataBase64: 'AAAA',
    }));
    const tooMany = validateToolInput({ ...validBase, files: elevenImages });
    expect(tooMany.ok).toBe(false);
    if (!tooMany.ok) expect(tooMany.status).toBe(400);
  });

  it('accepts valid text-only and file-only requests', () => {
    const textOnly = validateToolInput({
      ...validBase,
      problemText: '  Giải bất phương trình $x^2 - 4 > 0$  ',
    });
    expect(textOnly.ok).toBe(true);
    if (textOnly.ok) {
      expect(textOnly.data.problemText).toBe('Giải bất phương trình $x^2 - 4 > 0$');
      expect(textOnly.data.files).toEqual([]);
    }

    const fileOnly = validateToolInput(
      {
        ...validBase,
        files: [validFile],
        privacyConfirmed: true,
      },
      { requireFiles: true, requirePrivacy: true },
    );
    expect(fileOnly.ok).toBe(true);
    if (fileOnly.ok) {
      expect(fileOnly.data.files).toHaveLength(1);
      expect(fileOnly.data.privacyConfirmed).toBe(true);
    }
  });
});

describe('phase2 pedagogical prompts', () => {
  it('all 3 prompt builders enforce VAK anti-pseudoscience rule, LaTeX, and JSON-only output', () => {
    const p1 = buildHintLadderPrompt({
      grade: '11',
      studentLevel: 'very_weak',
      problemText: 'Tìm giới hạn $\\lim_{x\\to 1}(x^2-1)/(x-1)$',
      hasFiles: false,
    });
    const p2 = buildPracticeSheetPrompt({
      grade: '10',
      studentLevel: 'average',
      problemText: 'Giải phương trình bậc hai',
      hasFiles: true,
      problemCount: 5,
      includeWorkedExample: true,
    });
    const p3 = buildErrorAnalysisPrompt({
      grade: '12',
      studentLevel: 'good',
      problemText: 'Học sinh hay nhầm dấu đạo hàm',
    });

    for (const prompt of [p1, p2, p3]) {
      expect(prompt.systemInstruction).toContain('VAK');
      expect(prompt.systemInstruction).toContain('JSON');
      expect(prompt.systemInstruction).toContain('$...$');
    }

    expect(p2.userPrompt).toContain('5');
    expect(p2.userPrompt).toContain('workedExample');
    expect(p1.userPrompt).toContain('11');
    expect(p3.userPrompt).toContain('Học sinh hay nhầm dấu đạo hàm');
  });
});

describe('runGeminiJsonTool', () => {
  const prevKey = process.env.GEMINI_API_KEY;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
    else delete process.env.GEMINI_API_KEY;
  });

  it('returns parsed data when Gemini responds with fenced JSON', async () => {
    vi.spyOn(geminiModule, 'getGeminiClient').mockReturnValue({
      models: {
        generateContent: vi.fn().mockResolvedValue({
          text:
            '```json\n{"problemSummary":"Tính 1+1","hints":[{"level":1,"title":"Gợi ý","hint":"Cộng hai số","guidingQuestion":null}],"finalSolution":{"answer":"2","steps":["1+1=2"],"casioTip":null}}\n```',
        }),
      },
    } as never);

    const res = await runGeminiJsonTool({
      modelChoice: 'fast',
      systemInstruction: 'sys',
      userPrompt: 'usr',
      schema: HintLadderSchema,
    });

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.finalSolution.answer).toBe('2');
    }
  });

  it('returns 502 INVALID_OUTPUT when Gemini returns invalid JSON', async () => {
    vi.spyOn(geminiModule, 'getGeminiClient').mockReturnValue({
      models: {
        generateContent: vi.fn().mockResolvedValue({ text: 'Xin lỗi không giải được' }),
      },
    } as never);

    const res = await runGeminiJsonTool({
      modelChoice: 'fast',
      systemInstruction: 'sys',
      userPrompt: 'usr',
      schema: HintLadderSchema,
    });

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.status).toBe(502);
      expect(res.code).toBe('INVALID_OUTPUT');
    }
  });

  it('returns 429 RATE_LIMITED when Gemini throws 429', async () => {
    vi.spyOn(geminiModule, 'getGeminiClient').mockReturnValue({
      models: {
        generateContent: vi
          .fn()
          .mockRejectedValue({ status: 429, message: 'RESOURCE_EXHAUSTED' }),
      },
    } as never);

    const res = await runGeminiJsonTool({
      modelChoice: 'alt',
      systemInstruction: 'sys',
      userPrompt: 'usr',
      schema: HintLadderSchema,
    });

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.status).toBe(429);
      expect(res.code).toBe('RATE_LIMITED');
    }
  });

  it('returns 503 SERVER_ERROR when GEMINI_API_KEY is missing', async () => {
    delete process.env.GEMINI_API_KEY;

    const res = await runGeminiJsonTool({
      modelChoice: 'fast',
      systemInstruction: 'sys',
      userPrompt: 'usr',
      schema: HintLadderSchema,
    });

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.status).toBe(503);
      expect(res.code).toBe('SERVER_ERROR');
    }
  });

  it('normalizes both single HintLadder and multi-question exam HintCollection', () => {
    const multi = HintCollectionSchema.safeParse({
      examTitle: 'Đề cuối kỳ Toán 11',
      items: [
        {
          number: 'Câu 1',
          problemSummary: 'Tìm giới hạn',
          hints: [{ level: 1, title: 'Nhận dạng', hint: 'Chia cho $n^2$' }],
          finalSolution: { answer: '4', steps: ['Chia tử mẫu cho $n^2$'] },
        },
        {
          number: 'Câu 2',
          problemSummary: 'Cấp số cộng',
          hints: [{ level: 1, title: 'Công thức', hint: 'Dùng $u_n = u_1 + (n-1)d$' }],
          finalSolution: { answer: '29', steps: ['$u_8 = 4 + 5\\cdot 5 = 29$'] },
        },
      ],
    });
    expect(multi.success).toBe(true);
    if (multi.success) {
      expect(multi.data.items).toHaveLength(2);
      expect(multi.data.items[1]?.number).toBe('Câu 2');
    }

    const single = HintCollectionSchema.safeParse({
      problemSummary: 'Bài lẻ',
      hints: [{ level: 1, title: 'Bước 1', hint: 'Thay số' }],
      finalSolution: { answer: '9', steps: ['Thay $x=2$'] },
    });
    expect(single.success).toBe(true);
    if (single.success) {
      expect(single.data.items).toHaveLength(1);
      expect(single.data.items[0]?.number).toBe('Câu 1');
    }
  });
});
