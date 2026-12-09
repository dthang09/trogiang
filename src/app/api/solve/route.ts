import { requireAccess } from '@/lib/auth';
import { parseNdjsonLines, type StreamEvent } from '@/lib/exam-schema';
import {
  classifyGeminiError,
  getGeminiClient,
  resolveModelName,
} from '@/lib/gemini';
import { buildExamSolverPrompt } from '@/lib/prompts/exam-solver';
import { validateSolveRequest } from '@/lib/solve-validation';

export const maxDuration = 300;
export const dynamic = 'force-dynamic';

/** Streams pedagogically structured NDJSON exam solutions from Gemini for authenticated teachers. */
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

  const validation = validateSolveRequest(body);
  if (!validation.ok) {
    return Response.json(
      { error: validation.error },
      { status: validation.status },
    );
  }

  let ai: ReturnType<typeof getGeminiClient>;
  try {
    ai = getGeminiClient();
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : 'Thiếu biến môi trường GEMINI_API_KEY trên máy chủ.';
    return Response.json({ error: message }, { status: 503 });
  }

  const { files, options, modelChoice } = validation.data;
  const { systemInstruction, userPrompt } = buildExamSolverPrompt(options);
  const model = resolveModelName(modelChoice);

  const inlineDataParts = files.map((file) => ({
    inlineData: {
      mimeType: file.mimeType,
      data: file.dataBase64.trim(),
    },
  }));

  const encoder = new TextEncoder();
  let closed = false;
  const stream = new ReadableStream<Uint8Array>({
    cancel() {
      closed = true;
    },
    async start(controller) {
      const emit = (ev: StreamEvent) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(ev)}\n`));
        } catch {
          closed = true;
        }
      };

      let buffer = '';
      let sawDone = false;
      let questionCount = 0;
      let totalInvalid = 0;

      const applyParsed = (parsed: ReturnType<typeof parseNdjsonLines>) => {
        totalInvalid += parsed.invalidLines;
        for (const ev of parsed.events) {
          if (ev.event === 'question') questionCount += 1;
          if (ev.event === 'done') sawDone = true;
          emit(ev);
        }
        buffer = parsed.remainder;
      };

      try {
        const responseStream = await ai.models.generateContentStream({
          model,
          contents: [...inlineDataParts, { text: userPrompt }],
          config: {
            systemInstruction,
            temperature: 0.2,
            abortSignal: req.signal,
          },
        });

        for await (const chunk of responseStream) {
          if (closed || req.signal.aborted) break;
          const text = chunk.text ?? '';
          if (!text) continue;
          buffer += text;
          applyParsed(parseNdjsonLines(buffer));
        }

        if (!closed && !req.signal.aborted) {
          if (buffer.trim().length > 0) {
            applyParsed(parseNdjsonLines(`${buffer}\n`));
          }

          if (!sawDone) {
            if (questionCount === 0) {
              emit({
                event: 'error',
                code: 'INVALID_OUTPUT',
                message:
                  'Không nhận được câu lời giải nào hợp lệ. Vui lòng thử lại hoặc đổi chế độ xử lý.',
              });
            } else {
              emit({
                event: 'done',
                partial: totalInvalid > 0,
              });
            }
          }
        }
      } catch (err) {
        if (!closed && !req.signal.aborted) {
          const { code, message } = classifyGeminiError(err);
          emit({ event: 'error', code, message });
        }
      } finally {
        if (!closed) {
          closed = true;
          try {
            controller.close();
          } catch {
            // Stream already closed or cancelled by client.
          }
        }
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
    },
  });
}
