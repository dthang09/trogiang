import { z } from 'zod';

export const QuestionTypeSchema = z.enum([
  'mcq',
  'true_false',
  'short_answer',
  'essay',
]);

export type QuestionType = z.infer<typeof QuestionTypeSchema>;

export const SolveOptionsSchema = z.object({
  grade: z.string().min(1),
  studentLevel: z.enum(['very_weak', 'average', 'good']),
  detailLevel: z.enum(['concise', 'detailed']),
  includeFormulaSheet: z.boolean(),
});

export type SolveOptions = z.infer<typeof SolveOptionsSchema>;

export const QuestionSolutionSchema = z.object({
  number: z.string().min(1),
  section: z
    .string()
    .nullish()
    .transform((v) => v ?? undefined),
  type: QuestionTypeSchema,
  summary: z.string(),
  answer: z.string(),
  steps: z.array(z.string()),
  guidingQuestions: z
    .array(z.string())
    .nullish()
    .transform((v) => {
      if (!v) return undefined;
      const cleaned = v.map((s) => s.trim()).filter(Boolean);
      return cleaned.length > 0 ? cleaned : undefined;
    }),
  teachingTip: z.string(),
  commonMistake: z
    .string()
    .nullish()
    .transform((v) => v ?? undefined),
  casioTip: z
    .string()
    .nullish()
    .transform((v) => v ?? undefined),
});

export type QuestionSolution = z.infer<typeof QuestionSolutionSchema>;

export const FormulaItemSchema = z.object({
  title: z.string().min(1),
  content: z.string(),
  appliesTo: z
    .string()
    .nullish()
    .transform((v) => v ?? undefined),
});

export type FormulaItem = z.infer<typeof FormulaItemSchema>;

export const StreamEventSchema = z.discriminatedUnion('event', [
  z.object({
    event: z.literal('meta'),
    title: z.string(),
    totalEstimated: z
      .number()
      .int()
      .nonnegative()
      .nullish()
      .transform((v) => v ?? undefined),
  }),
  z.object({
    event: z.literal('question'),
    data: QuestionSolutionSchema,
  }),
  z.object({
    event: z.literal('formula'),
    data: FormulaItemSchema,
  }),
  z.object({
    event: z.literal('done'),
    partial: z
      .boolean()
      .nullish()
      .transform((v) => v ?? undefined),
  }),
  z.object({
    event: z.literal('error'),
    code: z.enum(['RATE_LIMITED', 'INVALID_OUTPUT', 'SERVER_ERROR']),
    message: z.string(),
  }),
]);

export type StreamEvent = z.infer<typeof StreamEventSchema>;

export interface ParsedNdjsonResult {
  events: StreamEvent[];
  remainder: string;
  invalidLines: number;
}

/**
 * Repairs unescaped single-backslash LaTeX commands inside raw JSON text before
 * `JSON.parse`: preserves already-escaped `\\`, `\"`, `\/`, `\uXXXX` while
 * escaping lone LaTeX backslashes (`\lim`, `\sqrt`, `\sin`, `\frac`, `\bar`,
 * `\neq`, `\to`, `\right`, etc.) that would otherwise throw SyntaxError or
 * silently corrupt into control characters (`\f`, `\b`, `\n`, `\t`, `\r`).
 */
export function repairLatexJsonEscapes(rawJson: string): string {
  return rawJson.replace(
    /\\(\\|"|\/|u[0-9a-fA-F]{4})|\\([bf]|r(?=[a-zA-Z])|n(?=(?:eq|e|abla|u|otin|ot|i|parallel|atural)\b)|t(?=(?:o|an|anh|imes|ext|extstyle|heta|au|riangle|op|ilde|herefore|frac)\b)|[^"\\/bfnrtu])/g,
    (match, validEsc: string | undefined, latexChar: string | undefined) => {
      if (validEsc !== undefined) return match;
      return `\\\\${latexChar}`;
    },
  );
}

/**
 * Parses complete NDJSON lines from a streaming text buffer while keeping any
 * incomplete trailing line in `remainder` and counting invalid lines.
 */
export function parseNdjsonLines(buffer: string): ParsedNdjsonResult {
  const parts = buffer.split('\n');
  const remainder = buffer.endsWith('\n') ? '' : (parts.pop() ?? '');
  if (buffer.endsWith('\n')) {
    parts.pop();
  }

  const events: StreamEvent[] = [];
  let invalidLines = 0;

  for (const rawLine of parts) {
    const trimmed = rawLine.trim();
    if (!trimmed || /^```/.test(trimmed)) {
      continue;
    }

    try {
      const parsed: unknown = JSON.parse(repairLatexJsonEscapes(trimmed));
      const validated = StreamEventSchema.safeParse(parsed);
      if (validated.success) {
        events.push(validated.data);
      } else {
        invalidLines += 1;
      }
    } catch {
      invalidLines += 1;
    }
  }

  return { events, remainder, invalidLines };
}
