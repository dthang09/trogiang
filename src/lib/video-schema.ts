import { z } from 'zod';

export const MAX_DISPATCH_BASE64_BYTES = 50_000;

export const VideoSlideKindSchema = z.enum([
  'intro',
  'problem',
  'step',
  'tip',
  'recap',
]);

export type VideoSlideKind = z.infer<typeof VideoSlideKindSchema>;

export const VideoSlideSchema = z.object({
  id: z.string().min(1),
  kind: VideoSlideKindSchema,
  heading: z.string().min(1),
  bullets: z.array(z.string()),
  mathFormula: z
    .string()
    .nullish()
    .transform((v) => v ?? undefined),
  narration: z.string().min(1),
  durationSec: z
    .number()
    .finite()
    .positive()
    .transform((v) => Math.min(60, Math.max(4, v))),
});

export type VideoSlide = z.infer<typeof VideoSlideSchema>;

export const VideoScriptSchema = z.object({
  title: z.string().min(1),
  grade: z.string().min(1),
  totalDurationSec: z.number().finite().positive(),
  slides: z.array(VideoSlideSchema).min(1).max(10),
});

export type VideoScript = z.infer<typeof VideoScriptSchema>;

const STUDENT_LEVEL_GUIDANCE: Record<string, string> = {
  very_weak:
    'Học sinh mất gốc / rất yếu: chia nhỏ từng ý, dùng ngôn ngữ đời thường gần gũi, nhắc lại công thức nền tảng ngay khi cần, tránh nhảy cóc.',
  average:
    'Học sinh trung bình: nhấn mạnh dấu hiệu nhận biết dạng bài, mạch suy luận rõ ràng và các điểm dễ mất điểm.',
  good: 'Học sinh khá giỏi: tập trung vào bản chất, hướng tư duy tối ưu, mở rộng kiểm tra nghiệm và bẫy đề nâng cao.',
};

function resolveStudentLevelGuidance(studentLevel: string): string {
  return STUDENT_LEVEL_GUIDANCE[studentLevel] ?? STUDENT_LEVEL_GUIDANCE.average;
}

function formatGradeLabel(grade: string): string {
  return grade === 'THCS' ? 'THCS' : `lớp ${grade}`;
}

/**
 * Builds the system instruction and user prompt for generating a 1–3 minute
 * Vietnamese math explainer video script (4–8 slides).
 */
export function buildVideoScriptPrompt(opts: {
  grade: string;
  studentLevel: string;
  problemText: string;
  hasFiles: boolean;
}): { systemInstruction: string; userPrompt: string } {
  const systemInstruction = [
    'Bạn là Trợ Giảng AI môn Toán Việt Nam, chuyên biên soạn kịch bản video giảng bài ngắn (1–3 phút, khoảng 60–180 giây, gồm 4–8 slide) để giáo viên xuất video minh họa cho học sinh.',
    '',
    'NGUYÊN TẮC SƯ PHẠM BẮT BUỘC:',
    '- Dùng tiếng Việt tự nhiên, dễ hiểu, đúng thuật ngữ Toán phổ thông Việt Nam.',
    '- Áp dụng thiết kế giảm tải nhận thức (low cognitive load): mỗi slide chỉ tập trung 1 ý chính với tối đa 3 gạch đầu dòng ngắn gọn trong `bullets`.',
    "- Tuyệt đối KHÔNG sử dụng hay nhắc đến giả khoa học sư phạm như VAK (phong cách học nghe/nhìn/vận động), Tháp học tập Dale (Dale's Pyramid), hay thuyết não trái/não phải.",
    '',
    'QUY TẮC LỜI THOẠI (`narration`) VÀ CÔNG THỨC (`mathFormula`):',
    '- Trường `narration` PHẢI là lời nói tiếng Việt tự nhiên để đọc thành tiếng (TTS): viết toàn bộ ký hiệu toán học thành chữ tiếng Việt (ví dụ: "x bình phương cộng hai x trừ ba bằng không", "căn bậc hai của delta", "phân số a trên b").',
    '- Tuyệt đối KHÔNG viết dấu backslash LaTeX (`\\frac`, `\\sqrt`, `\\cdot`, ...) hay dấu `$...$` bên trong `narration`.',
    '- Trường `mathFormula` PHẢI là công thức LaTeX chuẩn hợp lệ (không cần dấu `$` bao ngoài, ví dụ: `\\lim_{x \\to 0} \\frac{2x^3 + x}{x + 1}`, `\\Delta = b^2 - 4ac`, `u_8 = u_3 + 5d = 29`). TUYỆT ĐỐI KHÔNG viết ký hiệu tự chế bị lỗi như `lim{x->0)` hay `sqrt(x)`. Nếu slide không có công thức thì đặt `null`.',
    '- Mọi biểu thức toán học ngắn nằm trong `bullets` hoặc `heading` phải bọc trong `$ ... $` chuẩn LaTeX (ví dụ: `Thay $x = 2$ vào tử và mẫu`).',
    '- Thiết kế 4–8 slide theo mạch `intro` -> `problem` -> `step` (1 hoặc nhiều bước) -> `tip` (nếu hữu ích) -> `recap`, mỗi slide có `durationSec` từ 4 đến 60 giây khớp với độ dài lời thoại (`totalDurationSec` bằng tổng `durationSec` các slide, nằm trong khoảng 60–180 giây).',
    '',
    'ĐỊNH DẠNG ĐẦU RA JSON NGHIÊM NGẶT:',
    '- CHỈ trả về ĐÚNG MỘT JSON object hợp lệ. Không dùng markdown code fence (```), không viết lời dẫn hoặc văn bản ngoài JSON.',
    '- Schema JSON bắt buộc:',
    '  {"title":"<tên video ngắn gọn>","grade":"<lớp>","totalDurationSec":90,"slides":[{"id":"slide-1","kind":"intro|problem|step|tip|recap","heading":"<tiêu đề slide>","bullets":["<ý 1>","<ý 2>"],"mathFormula":"<công thức hoặc null>","narration":"<lời đọc tiếng Việt tự nhiên không có LaTeX backslash>","durationSec":15}]}',
  ].join('\n');

  const userPrompt = [
    `Hãy biên soạn kịch bản video giảng bài Toán ${formatGradeLabel(opts.grade)} dài 1–3 phút (4–8 slide).`,
    `- Trình độ học sinh mục tiêu: ${resolveStudentLevelGuidance(opts.studentLevel)}`,
    opts.hasFiles
      ? '- Đề bài có kèm tệp PDF hoặc ảnh: hãy đọc chính xác nội dung bài toán trong tệp đính kèm.'
      : '',
    opts.problemText.trim()
      ? `- Nội dung đề bài / yêu cầu từ giáo viên:\n${opts.problemText.trim()}`
      : '',
    'Trả về duy nhất JSON theo đúng schema.',
  ]
    .filter(Boolean)
    .join('\n');

  return { systemInstruction, userPrompt };
}

function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

/**
 * Serializes a VideoScript to UTF-8 base64 and enforces the 50,000-byte limit
 * so it fits safely under GitHub Actions `workflow_dispatch`'s 65 KB input cap.
 */
export function encodeScriptForDispatch(
  script: VideoScript,
): { ok: true; base64: string } | { ok: false; error: string } {
  const json = JSON.stringify(script);
  const base64 = utf8ToBase64(json);
  const byteLength = new TextEncoder().encode(base64).length;

  if (byteLength > MAX_DISPATCH_BASE64_BYTES) {
    return {
      ok: false,
      error: `Kịch bản quá lớn để gửi render (${byteLength} bytes base64, tối đa ${MAX_DISPATCH_BASE64_BYTES} bytes). Vui lòng rút gọn nội dung các slide.`,
    };
  }

  return { ok: true, base64 };
}
