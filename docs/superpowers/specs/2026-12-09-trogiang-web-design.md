# Trợ Giảng AI — Thiết kế web app

Ngày: 2026-12-09 · Trạng thái: đã duyệt

## 1. Mục đích & lý do

Người dùng là trợ giảng Toán (hiện dạy một lớp 11 rất yếu) và một người bạn. Hai người cần một web app online để:

- Tải đề PDF lên → nhận **PDF lời giải đơn giản nhất + giải thích dễ hiểu cho HS yếu** (giống bản đã làm thủ công cho đề cuối kỳ lớp 11: khoanh đáp án, lời giải ngắn, khung "Mẹo giảng HS yếu", tờ tóm tắt công thức).
- Tạo **video giảng bài** từ một câu/một đề.
- Dùng thêm các công cụ dạy học lấy từ bộ education skills đã cài.

Thành công = hai người dùng hằng tuần để chuẩn bị buổi dạy, ra tài liệu dùng được ngay mà không phải sửa nhiều.

## 2. Mục tiêu / Không làm / Tuyệt đối tránh

**Mục tiêu**
- 5 công cụ (mục 5), giao diện tiếng Việt, đẹp, mượt, tiết chế.
- Chạy online, **host miễn phí**, **không đăng nhập**.
- API key Gemini **không bao giờ lộ ra trình duyệt**.

**Không làm (bản này)**
- Tài khoản, cơ sở dữ liệu, chia sẻ giữa người dùng. Lịch sử chỉ lưu trong trình duyệt (localStorage/IndexedDB).
- Viết đè trực tiếp lên PDF gốc (mỗi đề bố cục khác nhau → lệch chữ). Web tạo **PDF lời giải mới** gồm đề (trích lại) + lời giải + mẹo giảng.
- Chế độ học sinh tự học (Domain 20 của education skills) — đây là công cụ cho người dạy.
- Hỗ trợ môn ngoài Toán ở mức tối ưu (vẫn chạy được nhưng prompt được tinh chỉnh cho Toán THPT).

**Tuyệt đối tránh**
- Giao diện sặc sỡ, gradient loè loẹt, emoji làm icon; hoặc ngược lại khô như form hành chính.
- Người lạ dùng ké key (có mã truy cập).
- Nội dung sư phạm giả khoa học (learning styles/VAK, kim tự tháp học tập…) — theo rule của education skills.

## 3. Ràng buộc

- Host: **Vercel Hobby** (miễn phí). Giới hạn: body request ~4.5 MB, thời gian hàm tối đa 300 s (đặt `maxDuration`), không có Chrome/FFmpeg.
- AI: **Gemini API gói miễn phí** (key của người dùng), hỗ trợ chọn model `gemini-3.1-flash-lite` (mặc định) hoặc `gemini-4-hydrogen` (cấu hình được qua biến môi trường). Gemini đọc PDF trực tiếp (giữ hình vẽ, bảng). Có xử lý thông báo thân thiện nếu chạm giới hạn tốc độ (429).
- Render HyperFrames cần Node 22+, Chrome, FFmpeg → chạy trên **GitHub Actions** (miễn phí).
- Người dùng: 2 người, tiếng Việt, dùng cả máy tính và điện thoại.
- Tài khoản **GitHub** và **Vercel** đã có sẵn (đều dùng gói miễn phí).
- Quyền riêng tư: vì dùng Gemini API miễn phí (Google có thể dùng dữ liệu để cải thiện sản phẩm), mọi nơi tải tài liệu — đặc biệt công cụ 5.5 — phải có cảnh báo bắt buộc che tên HS, lớp, trường và hồ sơ cá nhân.

## 4. Các phương án đã cân nhắc

| Phương án | Mô tả | Đánh đổi | Kết quả |
|---|---|---|---|
| **A. Next.js trên Vercel, key ở server** | API route gọi Gemini, streaming kết quả | Miễn phí, an toàn key; giới hạn thời gian/kích thước | **Đã chọn** |
| B. Render video HyperFrames trên Render free | Container có Chrome+FFmpeg | 512 MB RAM, ngủ đông → dễ lỗi | Loại |
| C. Web tĩnh, mỗi người tự dán key | GitHub Pages | Phải chia sẻ key, key nằm trong trình duyệt | Loại |

Bổ sung theo yêu cầu: **lựa chọn HyperFrames** cho video, render qua GitHub Actions (mục 5.2).

## 5. Tính năng

Thứ tự ưu tiên = thứ tự build.

### 5.1 Giải đề PDF → PDF lời giải (cốt lõi)
- Tải PDF (≤ 4 MB, kéo-thả hoặc chọn file) hoặc **nhiều ảnh chụp** (tối đa 10 trang, JPG/PNG). Ảnh được thu nhỏ/nén ngay trên trình duyệt (cạnh dài ~1600 px) để tổng request < 4 MB. *(Quyết định của builder.)*
- Tuỳ chọn: lớp, mức độ HS (Rất yếu / Trung bình / Khá), mức chi tiết, có/không "tờ tóm tắt công thức".
- Gemini trả về **JSON có cấu trúc** theo schema: danh sách câu → {số câu, phần, loại (trắc nghiệm / đúng-sai / trả lời ngắn / tự luận), đề tóm tắt, đáp án, các bước giải (LaTeX), mẹo giảng HS yếu, lỗi HS hay mắc, mẹo bấm Casio (nếu có)} + tờ tóm tắt công thức.
- Kết quả hiện **dần từng câu** (streaming) trên màn hình, có thể sửa tay từng ô trước khi xuất.
- **Hình vẽ, bảng, đồ thị của đề:** không vẽ lại. PDF lời giải đặt **các trang đề gốc** (render thành ảnh bằng pdf.js ngay trên trình duyệt) ở phần đầu, sau đó là lời giải từng câu có ghi số câu/trang để tra. Cắt riêng hình từng câu là việc để sau. *(Quyết định của builder.)*
- Xuất PDF: trang HTML in ấn (KaTeX cho công thức, font Be Vietnam Pro) → "Lưu PDF" bằng chức năng in của trình duyệt với CSS in A4 (nút bấm gọi `window.print()`, hướng dẫn chọn "Save as PDF"). Bố cục: đáp án tô đỏ, lời giải xanh, khung mẹo giảng nền xanh nhạt — giống bản thủ công.
- Nguồn prompt (chắt lọc từ skills): `worked-example-fading-designer`, `cognitive-load-analyser`, `error-analysis-protocol`, `adaptive-hint-sequence-designer`, `dual-coding-designer`, `explicit-instruction-sequence-builder`.

### 5.2 Video giảng bài (2 chế độ)
Đầu vào: **một câu** trong đề vừa giải, hoặc dán/tải một bài mới (thời lượng **1–3 phút/video**; muốn cả đề thì tạo từng câu riêng). Gemini tạo **kịch bản slide** (JSON: mỗi slide = tiêu đề, nội dung/công thức, lời đọc, thời lượng) theo cấu trúc giảng trực tiếp: mở bài → làm mẫu (think-aloud) → mẹo → tự kiểm tra.

- **Chế độ Nhanh (mặc định):** trình phát slide trong trình duyệt, hiệu ứng mượt, giọng đọc tiếng Việt dùng **Web Speech API** của trình duyệt (không tốn quota Gemini free). Tải về `.webm` bằng ghi canvas + audio (MediaRecorder).
- **Chế độ HyperFrames:** server gửi `workflow_dispatch` đến workflow GitHub Actions trong chính repo của app, kèm kịch bản JSON (với 1 câu 1–3 phút, JSON nhỏ hơn nhiều giới hạn ~65 KB). Workflow: cài Node 22 + FFmpeg → dựng composition HyperFrames từ template có sẵn trong repo + kịch bản → tạo giọng đọc tiếng Việt miễn phí, tự nhiên bằng **edge-tts** (`vi-VN-HoaiMyNeural` / `vi-VN-NamMinhNeural`, không tốn quota Gemini) → `npx hyperframes render` → đăng `.mp4` lên GitHub Release (tag `renders`). Web hỏi trạng thái mỗi ~10 s, xong thì hiện nút tải. Thời gian chờ dự kiến 2–5 phút.
- Cả hai chế độ: nút **"Tải project HyperFrames (.zip)"** để tự chỉnh / render trên máy.
- Nguồn: skills `hyperframes`, `hyperframes-cli`, `slideshow`, `think-aloud-script-generator`, `dual-coding-designer`.

### 5.3 Gợi ý từng bước cho một bài
Dán/chụp một bài → nhận **thang gợi ý 3–5 nấc** (từ gợi ý ý tưởng → gợi ý cụ thể → lời giải), để trợ giảng hỏi dần HS thay vì đưa đáp án ngay. Nguồn: `progressive-hint-ladder`, `adaptive-hint-sequence-designer`.

### 5.4 Tạo phiếu luyện tập tương tự
Từ một đề/một câu → phiếu bài tương tự, tăng dần độ khó (có bài mẫu giải sẵn → bài làm dở → bài tự làm), kèm đáp án tách trang. Xuất PDF giống 5.1. Nguồn: `practice-problem-sequence-designer`, `worked-example-fading-designer`, `retrieval-practice-generator`.

### 5.5 Phân tích lỗi sai bài làm HS
Chụp bài làm (bắt buộc che tên, lớp, trường) → chỉ ra lỗi, nguyên nhân gốc (hiểu sai khái niệm / tính toán / đọc đề), cách sửa và 2–3 câu luyện bù. Hiện **hộp xác nhận quyền riêng tư** (checkbox "Tôi đã che toàn bộ tên/thông tin cá nhân của HS") trước khi cho gửi vì dùng Gemini API gói miễn phí. Nguồn: `error-analysis-protocol`, `gap-analysis-from-student-work`, `feedback-quality-analyser`.

## 6. Giao diện (đã quyết theo yêu cầu "đẹp, mượt, không màu mè, không khô")

- Phong cách: hiện đại, tiết chế, nhiều khoảng trắng; nền trung tính (slate/zinc), **một màu nhấn** (xanh chàm/teal), bo góc mềm, bóng nhẹ.
- Font: **Be Vietnam Pro** (hiển thị tiếng Việt tốt).
- Chuyển động nhẹ (150–300 ms), tôn trọng `prefers-reduced-motion`; skeleton khi chờ AI; kết quả hiện dần.
- Sáng/tối theo hệ thống. Responsive (dùng được trên điện thoại).
- Bố cục: trang chủ là 5 thẻ công cụ; mỗi công cụ là trang 2 cột (trái: đầu vào/tuỳ chọn, phải: kết quả). Thanh bên gọn: công cụ + lịch sử.
- Đạt chuẩn tiếp cận cơ bản: tương phản 4.5:1, điều hướng bàn phím, nhãn rõ.
- Nguồn: skills `ui-ux-pro-max`, `design-system`, `ui-styling`.

```
┌──────────────┬───────────────────────────────────────┐
│ Trợ Giảng AI │  Giải đề PDF                          │
│              │  ┌─────────────┐  ┌──────────────────┐ │
│ ▸ Giải đề    │  │ Kéo thả PDF │  │ Câu 1 ✓ Đáp án C │ │
│   Video      │  │ Lớp: 11     │  │  Lời giải…       │ │
│   Gợi ý      │  │ Mức: Rất yếu│  │  [Mẹo giảng]     │ │
│   Luyện tập  │  │ [Giải đề]   │  │ Câu 2 … (đang…)  │ │
│   Chấm lỗi   │  └─────────────┘  │ [Xuất PDF][Video]│ │
│ ── Lịch sử   │                   └──────────────────┘ │
└──────────────┴───────────────────────────────────────┘
```

## 7. Kiến trúc & công nghệ (quyết định của builder, đã nêu với người dùng)

- **Next.js (App Router) + TypeScript + Tailwind + shadcn/ui**, deploy Vercel; code trên GitHub (repo này).
- **@google/genai** ở server. Model mặc định `gemini-3.1-flash-lite`, có nút chuyển sang `gemini-4-hydrogen` (cả hai đều cấu hình được qua biến môi trường `GEMINI_MODEL_FAST` / `GEMINI_MODEL_ALT` phòng khi tên model đổi).
- Structured output (JSON schema) + streaming. Có xử lý lỗi 429 (chạm quota free) kèm gợi ý đợi vài giây hoặc chuyển model.
- **Mã truy cập:** biến môi trường `ACCESS_CODE`; nhập một lần → cookie httpOnly; mọi API route kiểm tra cookie. Không có tài khoản.
- Biến môi trường: `GEMINI_API_KEY`, `ACCESS_CODE`, `GEMINI_MODEL_FAST`, `GEMINI_MODEL_ALT`, `GITHUB_TOKEN` (fine-grained: actions + contents của repo này), `GITHUB_REPO`. GitHub Actions workflow render không cần `GEMINI_API_KEY` vì dùng `edge-tts` miễn phí.
- Prompt hệ thống cho từng công cụ đặt trong `lib/prompts/`, chắt lọc từ các SKILL.md liệt kê ở trên; giữ rule sư phạm (không giả khoa học, nhắc quyền riêng tư, nêu rõ đây là bản nháp AI cần giáo viên kiểm tra).

## 8. Cách triển khai theo đợt *(quyết định của builder)*

- **Đợt 1:** nền tảng (giao diện, mã truy cập, deploy) + **5.1 Giải đề → PDF**. Dừng lại cho người dùng dùng thử và góp ý.
- **Đợt 2:** 5.3 Gợi ý từng bước + 5.4 Phiếu luyện tập + 5.5 Phân tích lỗi (dùng chung khung của 5.1).
- **Đợt 3:** 5.2 Video (Nhanh trước, HyperFrames sau).
- Điều kiện tiên quyết: thư mục này thành git repo và đẩy lên GitHub; kết nối Vercel với repo đó.

## 9. Để builder tự quyết

- Cách lưu lịch sử (localStorage vs IndexedDB), cấu trúc thư mục, thư viện animation.
- Xử lý PDF > 4 MB (thông báo nén, hoặc dùng Vercel Blob / Gemini Files API).
- Chi tiết template HyperFrames (bố cục slide, hiệu ứng) miễn là gọn, rõ, hợp lớp học.
- Repo public hay private (ảnh hưởng tải file render: public = link trực tiếp; private = server proxy bằng token).
- Mức test: unit cho parse/validate JSON schema và kiểm tra mã truy cập; kiểm tra thủ công với đề lớp 11 mẫu.

## 10. Rủi ro đã biết

- Gemini có thể giải sai → mọi màn kết quả có nhãn "Bản nháp AI — kiểm tra trước khi phát cho HS" và cho sửa tay.
- Gói miễn phí Gemini có giới hạn số lần gọi/phút (RPM) và có thể dùng dữ liệu để cải thiện sản phẩm → cần cảnh báo che thông tin HS và hiển thị thông báo rõ khi gặp lỗi 429.
- Tên model `gemini-3.1-flash-lite` / `gemini-4-hydrogen` cần khớp đúng mã API thực tế của Google AI Studio tại thời điểm chạy → đặt qua biến môi trường để đổi trong 5 giây không cần sửa code.
- `edge-tts` (dùng cho HyperFrames trên GitHub Actions) miễn phí và giọng tiếng Việt rất tự nhiên, nhưng là dịch vụ không chính thức của Microsoft nên có rủi ro đổi giao thức; có fallback tạo video không tiếng / phụ đề nếu TTS lỗi.
- Video `.webm` (chế độ Nhanh) một số máy cũ/iPhone mở kém → khuyên dùng chế độ HyperFrames khi cần `.mp4`.
