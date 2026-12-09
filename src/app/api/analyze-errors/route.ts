import { requireAccess } from '@/lib/auth';
import { runGeminiJsonTool } from '@/lib/gemini-json';
import { ErrorAnalysisSchema, validateToolInput } from '@/lib/phase2-schemas';
import { buildErrorAnalysisPrompt } from '@/lib/prompts/phase2-tools';

export const maxDuration = 300;
export const dynamic = 'force-dynamic';

/** Diagnoses student work errors and generates remedial practice for authenticated teachers. */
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

  const validation = validateToolInput(body, {
    requireFiles: true,
    requirePrivacy: true,
  });
  if (!validation.ok) {
    return Response.json(
      { error: validation.error },
      { status: validation.status },
    );
  }

  const { grade, studentLevel, problemText, files, modelChoice } =
    validation.data;
  const { systemInstruction, userPrompt } = buildErrorAnalysisPrompt({
    grade,
    studentLevel,
    problemText,
  });

  const result = await runGeminiJsonTool({
    modelChoice,
    systemInstruction,
    userPrompt,
    files,
    schema: ErrorAnalysisSchema,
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
