import { z } from 'zod';
import type { UploadFile } from '@/lib/client-files';
import { validateSolveRequest } from '@/lib/solve-validation';

const nullableString = () =>
  z
    .string()
    .nullish()
    .transform((v) => v ?? undefined);

export const HintItemSchema = z.object({
  level: z.number().int().positive(),
  title: z.string().min(1),
  hint: z.string().min(1),
  guidingQuestion: nullableString(),
});

export const HintLadderSchema = z.object({
  problemSummary: z.string().min(1),
  hints: z.array(HintItemSchema).min(1),
  finalSolution: z.object({
    answer: z.string().min(1),
    steps: z.array(z.string()),
    casioTip: nullableString(),
  }),
});

export type HintLadder = z.infer<typeof HintLadderSchema>;

export const HintQuestionItemSchema = HintLadderSchema.extend({
  number: z.string().min(1),
});

export type HintQuestionItem = z.infer<typeof HintQuestionItemSchema>;

const HintMultiRawSchema = z.object({
  examTitle: nullableString(),
  items: z.array(HintQuestionItemSchema).min(1),
});

/**
 * Accepts either a multi-question exam hint collection (`{ examTitle, items[] }`)
 * or a single-problem `HintLadder` and normalizes both to `{ examTitle, items }`.
 */
export const HintCollectionSchema = z
  .union([HintMultiRawSchema, HintLadderSchema])
  .transform((val) => {
    if ('items' in val) {
      return {
        examTitle: val.examTitle,
        items: val.items,
      };
    }
    return {
      examTitle: undefined,
      items: [{ number: 'Câu 1', ...val }],
    };
  });

export type HintCollection = z.infer<typeof HintCollectionSchema>;

export const ExamOutlineQuestionSchema = z.object({
  number: z.string().min(1),
  statement: z.string().min(1),
});

export const ExamOutlineSchema = z.object({
  examTitle: nullableString(),
  questions: z.array(ExamOutlineQuestionSchema).min(1),
});

export type ExamOutlineQuestion = z.infer<typeof ExamOutlineQuestionSchema>;
export type ExamOutline = z.infer<typeof ExamOutlineSchema>;

export const WorkedExampleSchema = z.object({
  problem: z.string().min(1),
  steps: z.array(z.string()),
  note: nullableString(),
});

export const FadedExampleSchema = z.object({
  problem: z.string().min(1),
  partialSteps: z.array(z.string()),
  blankPrompt: z.string().min(1),
  answer: z.string().min(1),
});

export const PracticeProblemSchema = z.object({
  number: z.string().min(1),
  difficulty: z.enum(['easy', 'medium', 'stretch']),
  problem: z.string().min(1),
  answer: z.string().min(1),
  shortSolution: z.string().min(1),
});

export const PracticeSheetSchema = z.object({
  title: z.string().min(1),
  topic: z.string().min(1),
  workedExample: WorkedExampleSchema.nullish().transform((v) => v ?? undefined),
  fadedExample: FadedExampleSchema.nullish().transform((v) => v ?? undefined),
  problems: z.array(PracticeProblemSchema).min(1),
});

export type PracticeSheet = z.infer<typeof PracticeSheetSchema>;

export const StudentErrorItemSchema = z.object({
  location: z.string().min(1),
  category: z.enum(['concept', 'calculation', 'misread', 'foundation']),
  whatWentWrong: z.string().min(1),
  howToExplain: z.string().min(1),
});

export const RemedialProblemSchema = z.object({
  problem: z.string().min(1),
  focus: z.string().min(1),
  answer: z.string().min(1),
});

export const ErrorAnalysisSchema = z.object({
  studentWorkSummary: z.string().min(1),
  errors: z.array(StudentErrorItemSchema),
  strengths: z.array(z.string()),
  remedialProblems: z.array(RemedialProblemSchema),
});

export type ErrorAnalysis = z.infer<typeof ErrorAnalysisSchema>;

function stripJsonCodeFence(rawText: string): string {
  const trimmed = rawText.trim();
  const fencedMatch = trimmed.match(/^```(?:json)?\s*\r?\n?([\s\S]*?)\r?\n?```$/i);
  if (fencedMatch) {
    return fencedMatch[1].trim();
  }
  return trimmed;
}

function repairInvalidJsonEscapes(text: string): string {
  // Repair lone LaTeX backslashes (e.g. \sqrt, \lim, \vec, \cdot) that break JSON.parse.
  return text.replace(/\\(?!["\\/bfnrtu])/g, '\\\\');
}

function tryParseJsonLoose(cleaned: string): { ok: true; value: unknown } | { ok: false } {
  const candidates = [cleaned];
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    const sliced = cleaned.slice(firstBrace, lastBrace + 1);
    if (sliced !== cleaned) candidates.push(sliced);
  }

  for (const candidate of candidates) {
    try {
      return { ok: true, value: JSON.parse(candidate) };
    } catch {
      try {
        return { ok: true, value: JSON.parse(repairInvalidJsonEscapes(candidate)) };
      } catch {
        // try next candidate
      }
    }
  }
  return { ok: false };
}

/**
 * Strips optional Markdown JSON code fences, parses JSON (with recovery for
 * unescaped LaTeX backslashes), and validates against the given Zod schema.
 */
export function parseGeminiJson<T>(
  rawText: string,
  schema: z.ZodType<T>,
): { ok: true; data: T } | { ok: false; error: string } {
  const cleaned = stripJsonCodeFence(rawText);
  if (!cleaned) {
    return { ok: false, error: 'Hệ thống trả về phản hồi rỗng. Vui lòng thử lại.' };
  }

  const parsedResult = tryParseJsonLoose(cleaned);
  if (!parsedResult.ok) {
    return {
      ok: false,
      error: 'Dữ liệu phản hồi chưa đúng định dạng chuẩn. Vui lòng bấm thử lại.',
    };
  }

  const validated = schema.safeParse(parsedResult.value);
  if (!validated.success) {
    return {
      ok: false,
      error: 'Cấu trúc phản hồi chưa khớp mẫu yêu cầu. Vui lòng thử lại.',
    };
  }

  return { ok: true, data: validated.data };
}

export type ToolInputFile = UploadFile;

export interface ValidatedToolInput {
  problemText: string;
  files: ToolInputFile[];
  grade: string;
  studentLevel: 'very_weak' | 'average' | 'good';
  modelChoice: 'fast' | 'alt';
  privacyConfirmed: boolean;
  extra?: Record<string, unknown>;
}

const ToolInputBodySchema = z.object({
  problemText: z
    .string()
    .nullish()
    .transform((v) => v ?? ''),
  files: z
    .array(z.unknown())
    .nullish()
    .transform((v) => v ?? []),
  grade: z.string().trim().min(1),
  studentLevel: z.enum(['very_weak', 'average', 'good']),
  modelChoice: z.enum(['fast', 'alt']),
  privacyConfirmed: z
    .boolean()
    .nullish()
    .transform((v) => v ?? false),
  extra: z.record(z.unknown()).optional(),
});

/**
 * Validates Phase 2 tool request payloads, enforcing optional privacy/file
 * requirements and reusing Phase 1 file/size validation (`validateSolveRequest`).
 */
export function validateToolInput(
  body: unknown,
  opts?: { requireFiles?: boolean; requirePrivacy?: boolean },
): { ok: true; data: ValidatedToolInput } | { ok: false; status: 400 | 413; error: string } {
  const parsed = ToolInputBodySchema.safeParse(body);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      error: 'Dữ liệu yêu cầu không hợp lệ.',
    };
  }

  const { grade, studentLevel, modelChoice, privacyConfirmed, extra } = parsed.data;
  const problemText = parsed.data.problemText.trim();
  const rawFiles = parsed.data.files;

  if (opts?.requirePrivacy && privacyConfirmed !== true) {
    return {
      ok: false,
      status: 400,
      error:
        'Vui lòng xác nhận đã che hoặc xóa thông tin cá nhân của học sinh trước khi gửi.',
    };
  }

  if (opts?.requireFiles && rawFiles.length === 0) {
    return {
      ok: false,
      status: 400,
      error: 'Vui lòng tải lên ít nhất 1 tệp PDF hoặc ảnh bài làm.',
    };
  }

  if (!problemText && rawFiles.length === 0) {
    return {
      ok: false,
      status: 400,
      error: 'Vui lòng nhập đề bài hoặc tải lên tệp PDF/ảnh.',
    };
  }

  let validatedFiles: ToolInputFile[] = [];
  if (rawFiles.length > 0) {
    const fileValidation = validateSolveRequest({
      files: rawFiles,
      options: {
        grade,
        studentLevel,
        detailLevel: 'detailed',
        includeFormulaSheet: false,
      },
      modelChoice,
    });
    if (!fileValidation.ok) {
      return fileValidation;
    }
    validatedFiles = fileValidation.data.files;
  }

  return {
    ok: true,
    data: {
      problemText,
      files: validatedFiles,
      grade,
      studentLevel,
      modelChoice,
      privacyConfirmed,
      ...(extra !== undefined ? { extra } : {}),
    },
  };
}
