const STUDENT_LEVEL_GUIDANCE: Record<string, string> = {
  very_weak:
    'Học sinh mất gốc / rất yếu: chia nhỏ từng ý, dùng ngôn ngữ đời thường gần gũi, nhắc lại công thức nền tảng ngay khi cần, tránh nhảy cóc.',
  average:
    'Học sinh trung bình: nhấn mạnh dấu hiệu nhận biết dạng bài, mạch suy luận rõ ràng và các điểm dễ mất điểm.',
  good:
    'Học sinh khá giỏi: tập trung vào bản chất, hướng tư duy tối ưu, mở rộng kiểm tra nghiệm và bẫy đề nâng cao.',
};

const SHARED_PEDAGOGICAL_RULES = [
  'NGUYÊN TẮC SƯ PHẠM BẮT BUỘC:',
  '- Dùng tiếng Việt tự nhiên, dễ hiểu, đúng thuật ngữ Toán phổ thông Việt Nam.',
  '- Viết mọi biểu thức và công thức toán học bằng LaTeX inline `$...$` (ví dụ: `$\\frac{x^2-1}{x-1}$`); trong chuỗi JSON nhớ escape dấu `\\` đầy đủ.',
  '- Áp dụng thiết kế giảm tải nhận thức (low cognitive load), giải thích tường minh và nâng đỡ từng bước.',
  "- Tuyệt đối KHÔNG sử dụng hay nhắc đến giả khoa học sư phạm như VAK (phong cách học nghe/nhìn/vận động), Tháp học tập Dale (Dale's Pyramid), hay thuyết não trái/não phải.",
  '',
  'ĐỊNH DẠNG ĐẦU RA JSON NGHIÊM NGẶT:',
  '- CHỈ trả về ĐÚNG MỘT JSON object hợp lệ. Không dùng markdown code fence (```), không viết lời dẫn hoặc văn bản ngoài JSON.',
].join('\n');

function resolveStudentLevelGuidance(studentLevel: string): string {
  return STUDENT_LEVEL_GUIDANCE[studentLevel] ?? STUDENT_LEVEL_GUIDANCE.average;
}

function formatGradeLabel(grade: string): string {
  return grade === 'THCS' ? 'THCS' : `lớp ${grade}`;
}

/**
 * Builds system instruction and user prompt for the progressive Hint Ladder tool.
 */
export function buildExamOutlinePrompt(opts: {
  grade: string;
  problemText: string;
  hasFiles: boolean;
}): { systemInstruction: string; userPrompt: string } {
  const systemInstruction = [
    'Bạn là trợ giảng Toán Việt Nam, chuyên đọc đề thi (PDF/ảnh/văn bản) và lập danh sách ĐẦY ĐỦ tất cả các câu hỏi trong đề.',
    '',
    'QUY TẮC BẮT BUỘC:',
    '- Đọc TOÀN BỘ tất cả các trang của đề (Phần I, Phần II, Phần III, Phần IV, Trắc nghiệm, Đúng/Sai, Trả lời ngắn, Tự luận).',
    '- TUYỆT ĐỐI KHÔNG BỎ SÓT bất kỳ câu nào — nếu đề có 14 câu phải liệt kê đủ 14 mục, nếu có 20 câu phải liệt kê đủ 20 mục.',
    '- Mỗi câu chỉ cần ghi `number` (ví dụ "Câu 1", "Câu 2", ..., "Câu 14") và `statement` (tóm tắt ngắn gọn 1–2 dòng đề bài câu đó, công thức bọc trong `$...$`). KHÔNG giải bài ở bước này.',
    '- CHỈ trả về ĐÚNG MỘT JSON object hợp lệ theo schema:',
    '  {"examTitle":"<tên đề thi hoặc null>","questions":[{"number":"Câu 1","statement":"<tóm tắt ngắn đề câu 1>"}]}',
  ].join('\n');

  const userPrompt = [
    `Hãy liệt kê ĐẦY ĐỦ tất cả các câu hỏi có trong đề Toán ${formatGradeLabel(opts.grade)} dưới đây.`,
    opts.hasFiles
      ? '- Đề có kèm tệp PDF hoặc nhiều ảnh: hãy duyệt hết từ trang đầu đến trang cuối, không dừng sớm.'
      : '',
    opts.problemText.trim()
      ? `- Nội dung đề bài:\n${opts.problemText.trim()}`
      : '',
    'Trả về duy nhất JSON theo đúng schema.',
  ]
    .filter(Boolean)
    .join('\n');

  return { systemInstruction, userPrompt };
}

export function buildHintLadderPrompt(opts: {
  grade: string;
  studentLevel: string;
  problemText: string;
  hasFiles: boolean;
  targetQuestion?: string;
}): { systemInstruction: string; userPrompt: string } {
  const targetRule = opts.targetQuestion
    ? `- CHỈ tạo thang gợi ý 4 đến 5 bậc cho ĐÚNG câu được yêu cầu là **${opts.targetQuestion}** trong đề (trả về mảng \`items\` gồm đúng 1 phần tử có \`number: "${opts.targetQuestion}"\`).`
    : '- Nếu chỉ có 1 bài, trả về mảng `items` gồm 1 mục (`Câu 1`); nếu có nhiều câu, tạo từng mục trong `items`.';

  const systemInstruction = [
    'Bạn là trợ giảng Toán Việt Nam, chuyên thiết kế thang gợi ý từng bước (Progressive Hint Ladder) để giáo viên dẫn dắt học sinh tự nghĩ thay vì chép ngay đáp án.',
    '',
    SHARED_PEDAGOGICAL_RULES,
    targetRule,
    '- Với mỗi câu, thiết kế 4 đến 5 bậc gợi ý (`hints`) tăng dần độ cụ thể: Bậc 1 gợi hướng nhận dạng/khái niệm; Bậc 2 nhắc công thức/định lý liên quan; Bậc 3 gợi bước biến đổi đầu tiên; Bậc 4–5 gần hoàn chỉnh nhưng vẫn để học sinh tự chốt kết quả. Không tiết lộ đáp án cuối trong `hints`.',
    '- Schema JSON bắt buộc:',
    '  {"examTitle":"<tên đề thi hoặc null>","items":[{"number":"Câu 1","problemSummary":"<tóm tắt ngắn đề bài câu này>","hints":[{"level":1,"title":"<tiêu đề ngắn>","hint":"<nội dung gợi ý>","guidingQuestion":"<câu hỏi dẫn dắt cho HS hoặc null>"}],"finalSolution":{"answer":"<đáp án cuối>","steps":["Bước 1: ...","Bước 2: ..."],"casioTip":"<mẹo bấm Casio fx-580VN X nếu hữu ích hoặc null>"}}]}',
  ].join('\n');

  const userPrompt = [
    opts.targetQuestion
      ? `Hãy tạo thang gợi ý từng bước CHI TIẾT cho đúng **${opts.targetQuestion}** trong đề Toán ${formatGradeLabel(opts.grade)}.`
      : `Hãy tạo thang gợi ý từng bước cho bài Toán ${formatGradeLabel(opts.grade)}.`,
    `- Trình độ học sinh mục tiêu: ${resolveStudentLevelGuidance(opts.studentLevel)}`,
    opts.hasFiles
      ? opts.targetQuestion
        ? `- Tệp PDF/ảnh đính kèm chứa cả đề: hãy tìm đúng **${opts.targetQuestion}** để đọc chính xác đề và hình vẽ (nếu có).`
        : '- Đề có kèm tệp PDF hoặc ảnh: hãy đọc chính xác nội dung bài toán trong tệp đính kèm.'
      : '',
    opts.problemText.trim()
      ? `- Nội dung đề bài / tóm tắt câu cần gợi ý:\n${opts.problemText.trim()}`
      : '',
    'Trả về duy nhất JSON theo đúng schema.',
  ]
    .filter(Boolean)
    .join('\n');

  return { systemInstruction, userPrompt };
}

/**
 * Builds system instruction and user prompt for the Worked Example -> Faded Example ->
 * Graduated Practice sheet generator.
 */
export function buildPracticeSheetPrompt(opts: {
  grade: string;
  studentLevel: string;
  problemText: string;
  hasFiles: boolean;
  problemCount: 3 | 5 | 8;
  includeWorkedExample: boolean;
}): { systemInstruction: string; userPrompt: string } {
  const exampleRule = opts.includeWorkedExample
    ? '- Bắt buộc tạo cả `workedExample` (ví dụ mẫu đầy đủ từng bước) VÀ `fadedExample` (ví dụ mờ hóa một phần để học sinh điền tiếp bước còn thiếu) bám sát dạng bài gốc.'
    : '- Đặt `workedExample: null` và `fadedExample: null` trong JSON.';

  const systemInstruction = [
    'Bạn là Trợ Giảng AI môn Toán Việt Nam, chuyên tạo phiếu luyện tập phân tầng (Worked Example -> Faded Example -> Thực hành tăng dần độ khó).',
    '',
    SHARED_PEDAGOGICAL_RULES,
    exampleRule,
    '- Danh sách `problems` phải chia độ khó hợp lý từ `easy` -> `medium` -> `stretch`, mỗi bài đều có `answer` và `shortSolution` ngắn gọn rõ ràng.',
    '- Schema JSON bắt buộc:',
    '  {"title":"<tên phiếu luyện tập>","topic":"<chủ đề Toán>","workedExample":{"problem":"...","steps":["Bước 1: ..."],"note":"<lưu ý hoặc null>"},"fadedExample":{"problem":"...","partialSteps":["Bước 1: ...","Bước 2: [...]"],"blankPrompt":"<yêu cầu HS tự hoàn thành phần còn trống>","answer":"<phần điền đúng & đáp án>"},"problems":[{"number":"Bài 1","difficulty":"easy|medium|stretch","problem":"...","answer":"...","shortSolution":"..."}]}',
  ].join('\n');

  const userPrompt = [
    `Hãy tạo phiếu luyện tập Toán ${formatGradeLabel(opts.grade)} gồm đúng ${opts.problemCount} bài tập trong mảng \`problems\`.`,
    `- Trình độ học sinh mục tiêu: ${resolveStudentLevelGuidance(opts.studentLevel)}`,
    `- Ví dụ mẫu (workedExample) và ví dụ mờ hóa (fadedExample): ${opts.includeWorkedExample ? 'Có, tạo đầy đủ cả workedExample và fadedExample.' : 'Không, đặt cả hai là null.'}`,
    opts.hasFiles
      ? '- Tham khảo dạng bài trong tệp PDF/ảnh đính kèm để sinh bài tập tương đồng và phát triển phù hợp.'
      : '',
    opts.problemText.trim()
      ? `- Bài mẫu / chủ đề giáo viên cung cấp:\n${opts.problemText.trim()}`
      : '',
    `Đảm bảo mảng \`problems\` có đúng ${opts.problemCount} phần tử và trả về duy nhất JSON.`,
  ]
    .filter(Boolean)
    .join('\n');

  return { systemInstruction, userPrompt };
}

/**
 * Builds system instruction and user prompt for diagnosing student math errors
 * and generating targeted remedial practice.
 */
export function buildErrorAnalysisPrompt(opts: {
  grade: string;
  studentLevel: string;
  problemText: string;
}): { systemInstruction: string; userPrompt: string } {
  const systemInstruction = [
    'Bạn là Trợ Giảng AI môn Toán Việt Nam, hỗ trợ giáo viên chẩn đoán lỗi sai trong bài làm học sinh và gợi ý cách giảng lại mang tính xây dựng.',
    '',
    SHARED_PEDAGOGICAL_RULES,
    '- Nhận xét khách quan, tôn trọng học sinh, luôn ghi nhận điểm làm đúng trong `strengths` trước khi sửa lỗi.',
    '- Phân loại từng lỗi vào đúng 1 trong 4 nhóm: `concept` (hổng khái niệm/công thức), `calculation` (sai tính toán/dấu), `misread` (đọc nhầm đề/điều kiện), `foundation` (hổng kiến thức nền lớp dưới).',
    '- Tạo 2–3 bài luyện khắc phục (`remedialProblems`) nhắm thẳng vào các lỗ hổng vừa phát hiện.',
    '- Không suy đoán hay nhắc thông tin cá nhân học sinh.',
    '- Schema JSON bắt buộc:',
    '  {"studentWorkSummary":"<tóm tắt bài làm và hướng làm của HS>","errors":[{"location":"<vị trí dòng/bước>","category":"concept|calculation|misread|foundation","whatWentWrong":"<lỗi sai cụ thể>","howToExplain":"<cách giáo viên giảng lại dễ hiểu>"}],"strengths":["<điểm HS làm đúng>"],"remedialProblems":[{"problem":"<bài tập khắc phục>","focus":"<lỗi/kỹ năng cần sửa>","answer":"<đáp án>"}]}',
  ].join('\n');

  const userPrompt = [
    `Hãy phân tích bài làm Toán ${formatGradeLabel(opts.grade)} trong tệp đính kèm.`,
    `- Trình độ học sinh mục tiêu: ${resolveStudentLevelGuidance(opts.studentLevel)}`,
    opts.problemText.trim()
      ? `- Ghi chú thêm của giáo viên:\n${opts.problemText.trim()}`
      : '',
    'Trả về duy nhất JSON theo đúng schema.',
  ]
    .filter(Boolean)
    .join('\n');

  return { systemInstruction, userPrompt };
}
