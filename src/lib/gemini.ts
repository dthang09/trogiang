import { GoogleGenAI } from '@google/genai';

export type ModelChoice = 'fast' | 'alt';

export interface ClassifiedGeminiError {
  code: 'RATE_LIMITED' | 'SERVER_ERROR';
  message: string;
}

const DEFAULT_MODEL_FAST = 'gemini-3.1-flash-lite';
const DEFAULT_MODEL_ALT = 'gemini-4-hydrogen';
const RATE_LIMIT_PATTERN = /429|RESOURCE_EXHAUSTED|quota|rate limit/i;
const OVERLOADED_PATTERN = /503|UNAVAILABLE|overloaded|service unavailable/i;
const NOT_FOUND_PATTERN = /404|NOT_FOUND|is not found/i;
const AUTH_ERROR_PATTERN = /401|403|API_KEY_INVALID|PERMISSION_DENIED|UNAUTHENTICATED/i;

export function isTransientUnavailableError(err: unknown): boolean {
  const errObj = typeof err === 'object' && err !== null ? (err as Record<string, unknown>) : null;
  const status = errObj?.status ?? errObj?.statusCode;
  const message =
    err instanceof Error
      ? err.message
      : typeof errObj?.message === 'string'
        ? errObj.message
        : typeof err === 'string'
          ? err
          : '';
  return status === 503 || OVERLOADED_PATTERN.test(message);
}

/** Resolves the Gemini model identifier from env vars with safe defaults. */
export function resolveModelName(choice: ModelChoice): string {
  if (choice === 'alt') {
    return process.env.GEMINI_MODEL_ALT || DEFAULT_MODEL_ALT;
  }
  return process.env.GEMINI_MODEL_FAST || DEFAULT_MODEL_FAST;
}

/** Maps raw Gemini SDK/HTTP errors into structured user-facing error payloads. */
export function classifyGeminiError(err: unknown): ClassifiedGeminiError {
  const errObj = typeof err === 'object' && err !== null ? (err as Record<string, unknown>) : null;
  const status = errObj?.status ?? errObj?.statusCode;
  const message =
    err instanceof Error
      ? err.message
      : typeof errObj?.message === 'string'
        ? errObj.message
        : typeof err === 'string'
          ? err
          : '';

  if (status === 429 || RATE_LIMIT_PATTERN.test(message)) {
    return {
      code: 'RATE_LIMITED',
      message:
        'API Gemini miễn phí đang chạm giới hạn tốc độ (429). Vui lòng đợi vài giây rồi thử lại hoặc chuyển sang model còn lại.',
    };
  }

  if (status === 503 || OVERLOADED_PATTERN.test(message)) {
    return {
      code: 'RATE_LIMITED',
      message:
        'Máy chủ Gemini đang quá tải tạm thời (503 ServiceUnavailable). Vui lòng thử lại sau vài giây hoặc chuyển sang model còn lại.',
    };
  }

  if (status === 404 || NOT_FOUND_PATTERN.test(message)) {
    return {
      code: 'SERVER_ERROR',
      message:
        'Không tìm thấy model Gemini đã cấu hình (404). Vui lòng kiểm tra lại GEMINI_MODEL_FAST / GEMINI_MODEL_ALT trên Vercel.',
    };
  }

  if (status === 401 || status === 403 || AUTH_ERROR_PATTERN.test(message)) {
    return {
      code: 'SERVER_ERROR',
      message:
        'API key Gemini không hợp lệ hoặc không đủ quyền (401/403). Vui lòng kiểm tra lại GEMINI_API_KEY trên Vercel.',
    };
  }

  return {
    code: 'SERVER_ERROR',
    message: 'Không thể kết nối hoặc xử lý phản hồi từ Gemini. Vui lòng thử lại.',
  };
}

/** Instantiates the server-only Gemini client; fails fast if GEMINI_API_KEY is unset. */
export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('Thiếu biến môi trường GEMINI_API_KEY trên máy chủ.');
  }
  return new GoogleGenAI({ apiKey });
}
