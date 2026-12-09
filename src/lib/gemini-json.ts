import type { z } from 'zod';
import {
  classifyGeminiError,
  getGeminiClient,
  isTransientUnavailableError,
  resolveModelName,
  type ModelChoice,
} from '@/lib/gemini';
import { parseGeminiJson, type ToolInputFile } from '@/lib/phase2-schemas';

export type GeminiJsonToolResult<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      status: 429 | 502 | 503;
      code: 'RATE_LIMITED' | 'INVALID_OUTPUT' | 'SERVER_ERROR';
      error: string;
    };

/**
 * Executes a single non-streaming Gemini JSON call with optional inline files,
 * validates the output with Zod, and maps Gemini/API errors to clean HTTP codes.
 */
export async function runGeminiJsonTool<T>(params: {
  modelChoice: ModelChoice;
  systemInstruction: string;
  userPrompt: string;
  files?: ToolInputFile[];
  schema: z.ZodType<T>;
  signal?: AbortSignal;
  maxOutputTokens?: number;
}): Promise<GeminiJsonToolResult<T>> {
  let ai: ReturnType<typeof getGeminiClient>;
  try {
    ai = getGeminiClient();
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : 'Thiếu biến môi trường GEMINI_API_KEY trên máy chủ.';
    return {
      ok: false,
      status: 503,
      code: 'SERVER_ERROR',
      error: message,
    };
  }

  const inlineDataParts = (params.files ?? []).map((file) => ({
    inlineData: {
      mimeType: file.mimeType,
      data: file.dataBase64.trim(),
    },
  }));

  const callOnce = () =>
    ai.models.generateContent({
      model: resolveModelName(params.modelChoice),
      contents: [...inlineDataParts, { text: params.userPrompt }],
      config: {
        systemInstruction: params.systemInstruction,
        responseMimeType: 'application/json',
        temperature: 0.2,
        maxOutputTokens: params.maxOutputTokens ?? 8192,
        abortSignal: params.signal,
      },
    });

  try {
    let response;
    try {
      response = await callOnce();
    } catch (firstErr) {
      if (!isTransientUnavailableError(firstErr) || params.signal?.aborted) {
        throw firstErr;
      }
      // Retry once after brief backoff for transient Gemini 503 spikes.
      await new Promise((r) => setTimeout(r, 1500));
      if (params.signal?.aborted) throw firstErr;
      response = await callOnce();
    }

    let parsed = parseGeminiJson(response.text ?? '', params.schema);
    if (!parsed.ok && !params.signal?.aborted) {
      // Retry once if the model returned malformed or truncated JSON.
      const retryResponse = await callOnce();
      parsed = parseGeminiJson(retryResponse.text ?? '', params.schema);
    }
    if (!parsed.ok) {
      return {
        ok: false,
        status: 502,
        code: 'INVALID_OUTPUT',
        error: parsed.error,
      };
    }

    return { ok: true, data: parsed.data };
  } catch (err) {
    const classified = classifyGeminiError(err);
    return {
      ok: false,
      status: classified.code === 'RATE_LIMITED' ? 429 : 503,
      code: classified.code,
      error: classified.message,
    };
  }
}
