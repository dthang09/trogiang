import { z } from 'zod';
import { SolveOptionsSchema } from '@/lib/exam-schema';

const MAX_IMAGES = 10;
export const MAX_TOTAL_BYTES = 3 * 1024 * 1024;

const ALLOWED_MIME_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

const SolveFileSchema = z.object({
  name: z.string().min(1),
  mimeType: z.enum(ALLOWED_MIME_TYPES),
  dataBase64: z.string().min(1),
});

const SolveRequestSchema = z.object({
  files: z.array(SolveFileSchema).min(1),
  options: SolveOptionsSchema,
  modelChoice: z.enum(['fast', 'alt']),
});

export type ValidatedSolveRequest = z.infer<typeof SolveRequestSchema>;

function estimateDecodedBytes(base64: string): number {
  const clean = base64.trim();
  const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((clean.length * 3) / 4) - padding);
}

/**
 * Validates the solve request payload, enforcing MIME allowlist, file count/mixing
 * rules (max 1 PDF or max 10 images, never mixed), and the 3 MB decoded byte limit.
 */
export function validateSolveRequest(
  body: unknown,
):
  | { ok: true; data: ValidatedSolveRequest }
  | { ok: false; status: 400 | 413; error: string } {
  const parsed = SolveRequestSchema.safeParse(body);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      error: 'Dữ liệu yêu cầu không hợp lệ hoặc định dạng tệp không được hỗ trợ.',
    };
  }

  const { files } = parsed.data;
  const pdfCount = files.filter((f) => f.mimeType === 'application/pdf').length;

  if (pdfCount > 1) {
    return {
      ok: false,
      status: 400,
      error: 'Chỉ hỗ trợ tối đa 1 tệp PDF mỗi lần giải.',
    };
  }

  if (pdfCount === 1 && files.length > 1) {
    return {
      ok: false,
      status: 400,
      error: 'Không thể gửi chung tệp PDF và ảnh trong cùng một lần giải.',
    };
  }

  if (pdfCount === 0 && files.length > MAX_IMAGES) {
    return {
      ok: false,
      status: 400,
      error: 'Chỉ hỗ trợ tối đa 10 ảnh mỗi lần giải.',
    };
  }

  let totalBytes = 0;
  for (const file of files) {
    totalBytes += estimateDecodedBytes(file.dataBase64);
    if (totalBytes > MAX_TOTAL_BYTES) {
      return {
        ok: false,
        status: 413,
        error:
          'Dung lượng tệp vượt quá giới hạn 3 MB. Vui lòng nén PDF hoặc giảm số ảnh.',
      };
    }
  }

  return { ok: true, data: parsed.data };
}
