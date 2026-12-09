import { requireAccess } from '@/lib/auth';
import { runGeminiJsonTool } from '@/lib/gemini-json';
import { PracticeSheetSchema, validateToolInput } from '@/lib/phase2-schemas';
import { buildPracticeSheetPrompt } from '@/lib/prompts/phase2-tools';

export const maxDuration = 300;
export const dynamic = 'force-dynamic';

type ProblemCount = 3 | 5 | 8;

function parsePracticeOptions(body: unknown):
  | { ok: true; problemCount: ProblemCount; includeWorkedExample: boolean }
  | { ok: false; error: string } {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return { ok: false, error: 'Dữ liệu yêu cầu không hợp lệ.' };
  }

  const record = body as Record<string, unknown>;
  const rawCount = record.problemCount;
  let problemCount: ProblemCount = 5;
  if (rawCount !== undefined) {
    if (rawCount === 3 || rawCount === 5 || rawCount === 8) {
      problemCount = rawCount;
    } else {
      return {
        ok: false,
        error: 'Số câu luyện tập không hợp lệ (chỉ hỗ trợ 3, 5 hoặc 8).',
      };
    }
  }

  const rawInclude = record.includeWorkedExample;
  let includeWorkedExample = true;
  if (rawInclude !== undefined) {
    if (typeof rawInclude === 'boolean') {
      includeWorkedExample = rawInclude;
    } else {
      return {
        ok: false,
        error: 'Tùy chọn kèm bài mẫu không hợp lệ.',
      };
    }
  }

  return { ok: true, problemCount, includeWorkedExample };
}

/** Generates a Faded Practice Worksheet JSON response for authenticated teachers. */
export async function POST(req: Request): Promise<Response> {
  const accessError = requireAccess(req);
  if (accessError) {
    return accessError;
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json(
      { error: 'Dữ liệu JSON gửi lên không hợp lệ.' },
      { status: 400 },
    );
  }

  const optionsCheck = parsePracticeOptions(body);
  if (!optionsCheck.ok) {
    return Response.json({ error: optionsCheck.error }, { status: 400 });
  }

  const validation = validateToolInput(body);
  if (!validation.ok) {
    return Response.json(
      { error: validation.error },
      { status: validation.status },
    );
  }

  const { grade, studentLevel, problemText, files, modelChoice } =
    validation.data;
  const { systemInstruction, userPrompt } = buildPracticeSheetPrompt({
    grade,
    studentLevel,
    problemText,
    hasFiles: files.length > 0,
    problemCount: optionsCheck.problemCount,
    includeWorkedExample: optionsCheck.includeWorkedExample,
  });

  const result = await runGeminiJsonTool({
    modelChoice,
    systemInstruction,
    userPrompt,
    files,
    schema: PracticeSheetSchema,
    signal: req.signal,
  });

  if (!result.ok) {
    return Response.json(
      { code: result.code, error: result.error },
      { status: result.status },
    );
  }

  return Response.json(result.data, { status: 200 });
}
