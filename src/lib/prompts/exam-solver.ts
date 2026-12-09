import type { SolveOptions } from '@/lib/exam-schema';

const STUDENT_LEVEL_GUIDANCE: Record<SolveOptions['studentLevel'], string> = {
  very_weak:
    'Học sinh mất gốc / rất yếu: tách nhỏ tối đa từng bước biến đổi, giải thích lý do từng phép tính bằng ngôn ngữ đời thường gần gũi, không nhảy cóc, ưu tiên nhắc lại công thức nền tảng ngay tại chỗ.',
  average:
    'Học sinh trung bình: trình bày rõ mạch tư duy từng bước, nhấn mạnh dấu hiệu nhận biết dạng bài và các bước dễ mất điểm.',
  good:
    'Học sinh khá giỏi: tập trung vào hướng tư duy tối ưu, bước biến đổi cốt lõi, cách kiểm tra nhanh và lưu ý bẫy đề nâng cao.',
};

const DETAIL_LEVEL_GUIDANCE: Record<SolveOptions['detailLevel'], string> = {
  concise:
    'Mức độ ngắn gọn: mỗi bước súc tích 1 câu rõ ý, tránh lan man nhưng vẫn đủ logic để học sinh theo kịp.',
  detailed:
    'Mức độ chi tiết: giải thích đầy đủ từng bước trung gian, nêu rõ vì sao chọn công thức hoặc phép biến đổi đó.',
};

/**
 * Builds the server-side system instruction and user prompt for streaming
 * pedagogically grounded NDJSON exam solutions.
 */
export function buildExamSolverPrompt(opts: SolveOptions): {
  systemInstruction: string;
  userPrompt: string;
} {
  const formulaRule = opts.includeFormulaSheet
    ? 'Sau khi giải xong toàn bộ các câu, xuất thêm các dòng {"event":"formula","data":{"title":"...","content":"...","appliesTo":"..."}} tổng hợp công thức trọng tâm dùng trong đề.'
    : 'Không cần xuất các dòng event "formula" trong lần giải này.';

  const systemInstruction = [
    'Bạn là Trợ Giảng AI môn Toán Việt Nam, hỗ trợ giáo viên giải đề và giảng lại thật dễ hiểu.',
    '',
    'NGUYÊN TẮC SƯ PHẠM BẮT BUỘC:',
    '- Áp dụng ví dụ mẫu tường minh từng bước (worked example) và giảm tải nhận thức (low cognitive load): mỗi phần tử trong `steps` là một bước ngắn, cụ thể, dễ theo dõi.',
    '- Dùng tiếng Việt tự nhiên, rõ ràng; công thức toán học viết bằng LaTeX inline `$...$` (ví dụ: `$\\lim_{x \\to 1} \\frac{x^2-1}{x-1}$`).',
    '- Luôn đưa 2–3 câu hỏi ngắn trong `guidingQuestions` (câu hỏi gợi mở theo mạch tư duy từ dễ đến khó) để giáo viên hỏi gợi ý học sinh tự tìm ra hướng làm bài trước khi xem lời giải, không lộ ngay đáp án.',
    '- Luôn đưa `teachingTip` thiết thực để giáo viên giảng lại cho học sinh yếu hiểu bản chất, kèm ví dụ/liên hệ đơn giản khi phù hợp.',
    '- Dự đoán lỗi sai phổ biến của học sinh trong `commonMistake` khi có nguy cơ nhầm lẫn dấu, điều kiện xác định, hoặc đọc sai đề.',
    '- Bổ sung `casioTip` hướng dẫn bấm máy Casio fx-580VN X (chọn mode, nhập biểu thức, kiểm tra nghiệm/đáp án) ở những câu tính toán hoặc trắc nghiệm có thể kiểm tra bằng máy tính.',
    '- Tuyệt đối KHÔNG sử dụng hay nhắc đến giả khoa học sư phạm như VAK (phong cách học nghe/nhìn/vận động), Tháp học tập Dale (Dale\'s Pyramid), hay thuyết não trái/não phải.',
    '',
    'ĐỊNH DẠNG ĐẦU RA NDJSON NGHIÊM NGẶT:',
    '- CHỈ xuất định dạng NDJSON (mỗi dòng là ĐÚNG MỘT JSON object hợp lệ). Không dùng markdown code fence (```), không viết lời dẫn hoặc văn bản ngoài JSON.',
    '- QUAN TRỌNG VỀ ESCAPE JSON: Mọi lệnh LaTeX trong chuỗi JSON PHẢI viết 2 dấu gạch chéo ngược (ví dụ: "\\\\frac{1}{2}", "\\\\bar{x}", "\\\\neq", "\\\\lim", "\\\\sqrt{x}", "\\\\sin x"). Không bỏ sót bất kỳ câu nào trong đề.',
    '- Dòng đầu tiên: {"event":"meta","title":"<tên đề hoặc chủ đề ngắn>","totalEstimated":<số câu ước lượng>}',
    '- Tiếp theo, mỗi câu một dòng theo đúng thứ tự đề:',
    '  {"event":"question","data":{"number":"Câu 1","section":"<tên phần nếu có>","type":"mcq|true_false|short_answer|essay","summary":"<tóm tắt yêu cầu câu>","answer":"<đáp án chốt>","guidingQuestions":["<câu hỏi gợi mở 1 giúp HS nhận dạng/bắt đầu>","<câu hỏi gợi mở 2 dẫn tới bước biến đổi chính>"],"steps":["Bước 1: ...","Bước 2: ..."],"teachingTip":"<gợi ý giảng dễ hiểu>","commonMistake":"<lỗi hay gặp nếu có>","casioTip":"<mẹo Casio fx-580VN X nếu hữu ích>"}}',
    '- Với câu trắc nghiệm đúng/sai (`true_false`), nêu rõ kết quả từng ý a, b, c, d trong `answer` và giải thích từng ý trong `steps`.',
    `- ${formulaRule}`,
    '- Dòng cuối cùng: {"event":"done"}',
  ].join('\n');

  const userPrompt = [
    `Hãy giải chi tiết toàn bộ đề Toán lớp ${opts.grade} được đính kèm theo cấu hình sau:`,
    `- Trình độ học sinh mục tiêu: ${STUDENT_LEVEL_GUIDANCE[opts.studentLevel]}`,
    `- Độ chi tiết lời giải: ${DETAIL_LEVEL_GUIDANCE[opts.detailLevel]}`,
    `- Bảng công thức tổng hợp (event "formula"): ${opts.includeFormulaSheet ? 'Có, xuất các event formula sau khi giải hết câu hỏi.' : 'Không.'}`,
    'Bắt đầu ngay bằng dòng JSON `meta` và giữ nguyên thứ tự từng câu trong đề.',
  ].join('\n');

  return { systemInstruction, userPrompt };
}
