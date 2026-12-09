import { requireAccess } from '@/lib/auth';
import { runGeminiJsonTool } from '@/lib/gemini-json';
import {
  ExamOutlineSchema,
  HintCollectionSchema,
  validateToolInput,
} from '@/lib/phase2-schemas';
import {
  buildExamOutlinePrompt,
  buildHintLadderPrompt,
} from '@/lib/prompts/phase2-tools';

export const maxDuration = 300;
export const dynamic = 'force-dynamic';

export async function POST(req: Request): Promise<Response> {
  const authError = requireAccess(req);
  if (authError) return authError;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json(
      { error: 'Dữ liệu gửi lên không đúng định dạng JSON.' },
      { status: 400 },
    );
  }

  const validation = validateToolInput(body);
  if (!validation.ok) {
    return Response.json(
      { error: validation.error },
      { status: validation.status },
    );
  }

  const record =
    typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
  const action = record.action === 'extract' ? 'extract' : 'hints';
  const targetQuestion =
    typeof record.targetQuestion === 'string' && record.targetQuestion.trim()
      ? record.targetQuestion.trim()
      : undefined;

  const { grade, studentLevel, problemText, files, modelChoice } =
    validation.data;

  if (action === 'extract') {
    const { systemInstruction, userPrompt } = buildExamOutlinePrompt({
      grade,
      problemText,
      hasFiles: files.length > 0,
    });

    const result = await runGeminiJsonTool({
      modelChoice,
      systemInstruction,
      userPrompt,
      files,
      schema: ExamOutlineSchema,
      signal: req.signal,
      maxOutputTokens: 8192,
    });

    if (!result.ok) {
      return Response.json(
        { code: result.code, error: result.error },
        { status: result.status },
      );
    }

    return Response.json(result.data, { status: 200 });
  }

  const { systemInstruction, userPrompt } = buildHintLadderPrompt({
    grade,
    studentLevel,
    problemText,
    hasFiles: files.length > 0,
    targetQuestion,
  });

  const result = await runGeminiJsonTool({
    modelChoice,
    systemInstruction,
    userPrompt,
    files,
    schema: HintCollectionSchema,
    signal: req.signal,
    maxOutputTokens: 8192,
  });

  if (!result.ok) {
    return Response.json(
      { code: result.code, error: result.error },
      { status: result.status },
    );
  }

  return Response.json(result.data, { status: 200 });
}
